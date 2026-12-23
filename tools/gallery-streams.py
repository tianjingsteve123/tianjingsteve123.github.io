"""Export adaptive HLS and chapter cues for the homepage's inline MP4s."""
import hashlib
import json
import math
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory


def timestamp(value):
    seconds, ms = divmod(round(float(value) * 1000), 1000)
    minutes, seconds = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    return f"{hours:02}:{minutes:02}:{seconds:02}.{ms:03}"


def probe(source, *options):
    return json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", *options, "-of", "json", source,
    ]))


def convert(source, *options):
    subprocess.run([
        "ffmpeg", "-nostdin", "-v", "error", "-threads", "2", "-i", source,
        "-map", "0:v:0", "-map", "0:a:0", "-map_metadata", "-1", "-map_chapters", "-1",
        "-fflags", "+bitexact", *options,
    ], check=True)


def encode_low(source, output):
    info = probe(source, "-select_streams", "a:0", "-read_intervals", "%+#1",
                 "-show_entries", "stream=sample_rate,time_base,duration_ts:packet=pts")
    audio = info["streams"][0]
    rate = audio["sample_rate"]
    if audio["time_base"] != f"1/{rate}":
        raise ValueError(f"Expected an audio clock in samples for {source}")
    # FFmpeg's AAC encoder adds 1024 samples of priming. Match the input's
    # priming and avoid padding the last packet with an extra partial frame.
    lead = -info["packets"][0]["pts"] - 1024
    audio_filter = (f"adelay={lead}S:all=1,asetpts=PTS-{lead}" if lead > 0
                    else f"atrim=end_sample={audio['duration_ts']}")
    convert(source,
            "-vf", "scale=416:234:flags=lanczos,setsar=1", "-c:v", "libx264",
            "-threads", "1", "-preset", "fast", "-profile:v", "high", "-level:v", "3.1",
            "-pix_fmt", "yuv420p", "-b:v", "120k", "-maxrate", "120k", "-bufsize", "168k",
            "-g", "1000", "-sc_threshold", "0", "-keyint_min", "1",
            "-force_key_frames", "source", "-forced-idr", "1", "-fps_mode", "passthrough",
            "-enc_time_base:v", "demux", "-video_track_timescale", "15360",
            "-movie_timescale", rate, "-af", audio_filter,
            "-c:a", "aac", "-ac", "2", "-b:a", "80k", "-movflags", "+faststart", output)


def package(source, folder, seconds="4"):
    folder.mkdir()
    convert(source,
            "-c", "copy", "-f", "hls", "-hls_time", seconds, "-hls_segment_type", "fmp4",
            "-hls_flags", "independent_segments", "-hls_playlist_type", "vod",
            "-hls_fmp4_init_filename", "init.mp4", "-hls_segment_filename",
            folder / "%03d.mp4", folder / "index.m3u8")


def variant(folder, prefix="", playlist="index.m3u8"):
    # RFC 8216 defines peak bitrate over consecutive segments totaling
    # between half and one and a half times the target duration.
    lines = (folder / playlist).read_text().splitlines()
    target = int(next(s.split(":")[1] for s in lines if s.startswith("#EXT-X-TARGETDURATION:")))
    times = [float(s.split(":")[1].rstrip(",")) for s in lines if s.startswith("#EXTINF:")]
    bits = [8 * (folder / s).stat().st_size for s in lines if s and not s.startswith("#")]
    peak = 0
    for start in range(len(bits)):
        elapsed = size = 0
        for i in range(start, len(bits)):
            elapsed += times[i]
            size += bits[i]
            if elapsed > 1.5 * target:
                break
            if elapsed >= 0.5 * target:
                peak = max(peak, size / elapsed)
    init = folder / "init.mp4"
    header = init.read_bytes()
    offset = header.index(b"avcC") + 5
    codec = header[offset:offset + 3].hex()
    video = probe(init, "-select_streams", "v:0", "-show_entries", "stream=width,height")["streams"][0]
    return (f"#EXT-X-STREAM-INF:BANDWIDTH={math.ceil(peak)},AVERAGE-BANDWIDTH={math.ceil(sum(bits) / sum(times))},"
            f'CODECS="avc1.{codec},mp4a.40.2",RESOLUTION={video["width"]}x{video["height"]},FRAME-RATE=30.000\n'
            f"{prefix}{playlist}\n")


def packet_signature(path):
    """Compare every encoded sample and its exact clock, ignoring interleaving."""
    packets = probe(path, "-show_packets", "-show_data_hash", "sha256",
                    "-show_entries", "packet=stream_index,pts,dts,duration,flags,data_hash")["packets"]
    return sorted(packets, key=lambda p: (p["stream_index"], p["dts"]))


def quick_start(dest):
    """Shorten only the opening segment. Existing playlists and HD links stay valid."""
    playlists = []
    with TemporaryDirectory() as tmp:
        for level in ("", "low"):
            original = dest / level
            prefix = Path(tmp) / ("normal" if not level else level)
            first = prefix.with_suffix(".mp4")
            init = (original / "init.mp4").read_bytes()
            first.write_bytes(init + (original / "000.mp4").read_bytes())
            package(first, prefix, "1.4")
            parts = sorted(prefix.glob("[0-9]*.mp4"))
            if len(parts) < 2:
                # A short clip may have no second keyframe in the opening segment.
                (dest / "start.m3u8").write_bytes((dest / "master.m3u8").read_bytes())
                return
            joined = prefix / "reassembled.mp4"
            joined.write_bytes(init + b"".join(p.read_bytes() for p in parts))
            if packet_signature(first) != packet_signature(joined):
                raise ValueError(f"Opening segment changed for {original}")
            # Keep the original initialization, target duration and subsequent segments.
            manifest = (original / "index.m3u8").read_text()
            opening = (prefix / "index.m3u8").read_text()
            start = opening[opening.index("#EXTINF:"):opening.index("#EXT-X-ENDLIST")]
            for p in parts:
                start = start.replace(p.name, "start-" + p.name)
            result = manifest[:manifest.index("#EXTINF:")] + start + manifest.split("000.mp4\n", 1)[1]
            playlists.append((original, parts, result))
        if playlists[0][2] != playlists[1][2]:
            raise ValueError(f"Rendition clocks differ for {dest}")
        for folder, parts, playlist in playlists:
            for p in parts:
                (folder / ("start-" + p.name)).write_bytes(p.read_bytes())
            (folder / "quick.m3u8").write_text(playlist)
        master = ("#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-INDEPENDENT-SEGMENTS\n"
                  + variant(dest, "", "quick.m3u8") + variant(dest / "low", "low/", "quick.m3u8"))
        (dest / "start.m3u8").write_text(master)


def export(source):
    version = hashlib.sha256(source.read_bytes()).hexdigest()[:12]
    dest = source.parent / "hls" / f"{source.stem.removesuffix('-inline')}-{version}"
    dest.parent.mkdir(exist_ok=True)
    if (dest / "master.m3u8").exists():
        if not (dest / "start.m3u8").exists():
            quick_start(dest)
        print("Available", dest.name)
        return
    with TemporaryDirectory(dir=dest.parent) as tmp:
        folder = Path(tmp) / "stream"
        package(source, folder)
        low = Path(tmp) / "low.mp4"
        encode_low(source, low)
        package(low, folder / "low")
        if (folder / "index.m3u8").read_bytes() != (folder / "low/index.m3u8").read_bytes():
            raise ValueError(f"Segment boundaries differ for {source}")
        master = ("#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-INDEPENDENT-SEGMENTS\n"
                  + variant(folder) + variant(folder / "low", "low/"))
        (folder / "master.m3u8").write_text(master, encoding="utf-8")
        chapters = probe(source, "-show_chapters")["chapters"]
        if chapters:
            cues = [
                f"{timestamp(c['start_time'])} --> {timestamp(c['end_time'])}\n{c['tags']['title']}\n"
                for c in chapters
            ]
            (folder / "chapters.vtt").write_text("WEBVTT\n\n" + "\n".join(cues), encoding="utf-8")
        if dest.exists():
            # Upgrade a published single-rendition folder without changing its files.
            if (dest / "index.m3u8").read_bytes() != (folder / "index.m3u8").read_bytes():
                raise ValueError(f"Existing playlist differs for {source}")
            (folder / "low").rename(dest / "low")
            (folder / "master.m3u8").rename(dest / "master.m3u8")
        else:
            folder.rename(dest)
    quick_start(dest)
    print("Exported", dest.name)


if __name__ == "__main__":
    gallery = Path(__file__).resolve().parents[1] / "site" / "assets" / "gallery"
    for clip in sorted(gallery.glob("*-inline.mp4")):
        export(clip)
