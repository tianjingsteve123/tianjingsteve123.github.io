"""Export native HLS and WebVTT chapters for the homepage's inline MP4s."""
import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory


def timestamp(value):
    seconds, ms = divmod(round(float(value) * 1000), 1000)
    minutes, seconds = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    return f"{hours:02}:{minutes:02}:{seconds:02}.{ms:03}"


def export(source):
    version = hashlib.sha256(source.read_bytes()).hexdigest()[:12]
    dest = source.parent / "hls" / f"{source.stem.removesuffix('-inline')}-{version}"
    dest.parent.mkdir(exist_ok=True)
    if dest.exists():
        print("Already exported", dest.name)
        return
    with TemporaryDirectory(dir=dest.parent) as tmp:
        folder = Path(tmp)
        subprocess.run([
            "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-i", source,
            "-map", "0:v:0", "-map", "0:a:0", "-map_metadata", "-1", "-map_chapters", "-1",
            "-c", "copy", "-fflags", "+bitexact", "-f", "hls", "-hls_time", "4",
            "-hls_segment_type", "fmp4", "-hls_flags", "independent_segments",
            "-hls_playlist_type", "vod", "-hls_fmp4_init_filename", "init.mp4",
            "-hls_segment_filename", folder / "%03d.mp4", folder / "index.m3u8",
        ], check=True)
        chapters = json.loads(subprocess.check_output([
            "ffprobe", "-v", "error", "-show_chapters", "-of", "json", source,
        ]))["chapters"]
        if chapters:
            cues = [
                f"{timestamp(c['start_time'])} --> {timestamp(c['end_time'])}\n{c['tags']['title']}\n"
                for c in chapters
            ]
            (folder / "chapters.vtt").write_text("WEBVTT\n\n" + "\n".join(cues), encoding="utf-8")
        folder.rename(dest)
    print("Exported", dest.name)


if __name__ == "__main__":
    gallery = Path(__file__).resolve().parents[1] / "site" / "assets" / "gallery"
    for clip in sorted(gallery.glob("*-inline.mp4")):
        export(clip)
