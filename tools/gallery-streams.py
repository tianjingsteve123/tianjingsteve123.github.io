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


def package(source, folder):
    folder.mkdir()
    convert(source,
            "-c", "copy", "-f", "hls", "-hls_time", "4", "-hls_segment_type", "fmp4",
            "-hls_flags", "independent_segments", "-hls_playlist_type", "vod",
            "-hls_fmp4_init_filename", "init.mp4", "-hls_segment_filename",
            folder / "%03d.mp4", folder / "index.m3u8")


def variant(folder, prefix=""):
    # RFC 8216 defines peak bitrate over consecutive segments totaling
    # between half and one and a half times the target duration.
    lines = (folder / "index.m3u8").read_text().splitlines()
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
            f"{prefix}index.m3u8\n")


def export(source):
    version = hashlib.sha256(source.read_bytes()).hexdigest()[:12]
    dest = source.parent / "hls" / f"{source.stem.removesuffix('-inline')}-{version}"
    dest.parent.mkdir(exist_ok=True)
    if (dest / "master.m3u8").exists():
        print("Already exported", dest.name)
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
    print("Exported", dest.name)


if __name__ == "__main__":
    gallery = Path(__file__).resolve().parents[1] / "site" / "assets" / "gallery"
    for clip in sorted(gallery.glob("*-inline.mp4")):
        export(clip)
