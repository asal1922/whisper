
import asyncio
import websockets
import json
import whisper
import numpy as np
import subprocess
import tempfile
import base64
import os

model = whisper.load_model("base")

sr = 16000
chunk_sec = 6
chunk_samples = sr * chunk_sec

async def process_audio(websocket):
    print("Client connected")
    last_lang = None

    try:
        async for message in websocket:
            msg = json.loads(message)

            if "audioBase64" in msg:
                audio_base64 = msg["audioBase64"]
                if ',' in audio_base64:
                    audio_base64 = audio_base64.split(",")[1]

                audio_data = base64.b64decode(audio_base64)

                with tempfile.NamedTemporaryFile(suffix=".webm", delete=False) as f_webm:
                    f_webm.write(audio_data)
                    webm_path = f_webm.name

                with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f_wav:
                    wav_path = f_wav.name

                command = [
                    "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                    "-err_detect", "ignore_err",
                    "-i", webm_path,
                    "-ar", str(sr),
                    "-ac", "1",
                    "-f", "wav",
                    wav_path
                ]
                proc = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)

                if proc.returncode != 0:
                    print("🔴 ffmpeg error:", proc.stderr.decode())
                    await websocket.send(json.dumps({
                        "type": "error",
                        "message": "خطا در تبدیل صوت به WAV"
                    }, ensure_ascii=False))
                    os.remove(webm_path)
                    os.remove(wav_path)
                    continue

                try:
                    audio = whisper.load_audio(wav_path)
                except Exception as e:
                    print("🔴 whisper.load_audio error:", e)
                    await websocket.send(json.dumps({
                        "type": "error",
                        "message": "خطا در بارگذاری فایل صوتی WAV"
                    }, ensure_ascii=False))
                    os.remove(webm_path)
                    os.remove(wav_path)
                    continue

                os.remove(webm_path)
                os.remove(wav_path)

                total_chunks = len(audio) // chunk_samples

                for i in range(total_chunks):
                    start = i * chunk_samples
                    end = start + chunk_samples
                    chunk = audio[start:end]

                    if len(chunk) < chunk_samples:
                        continue

                    chunk_padded = whisper.pad_or_trim(chunk)
                    result = model.transcribe(chunk_padded, without_timestamps=False)
                    segments = result.get("segments", [])

                    if not segments:
                        await websocket.send(json.dumps({
                            "type": "silence",
                            "start": i * chunk_sec,
                            "end": (i + 1) * chunk_sec,
                            "duration": chunk_sec
                        }))
                        continue

                    lang = result.get("language", "unknown")
                    if lang != last_lang:
                        last_lang = lang

                    is_speaking = False

                    for idx, seg in enumerate(segments):
                        seg_start = seg["start"]
                        seg_end = seg["end"]
                        text = seg["text"].strip()

                        if not is_speaking:
                            is_speaking = True
                            await websocket.send(json.dumps({
                                "type": "speech_start",
                                "time": seg_start + i * chunk_sec
                            }))

                        await websocket.send(json.dumps({
                            "type": "speech_segment",
                            "start": seg_start + i * chunk_sec,
                            "end": seg_end + i * chunk_sec,
                            "language": lang,
                            "text": f"[{lang.upper()}] {text}"
                        }, ensure_ascii=False))

                        if idx < len(segments) - 1:
                            next_start = segments[idx + 1]["start"]
                            silence_duration = next_start - seg_end
                            if silence_duration > 1.0:
                                await websocket.send(json.dumps({
                                    "type": "silence",
                                    "start": seg_end + i * chunk_sec,
                                    "end": next_start + i * chunk_sec,
                                    "duration": silence_duration
                                }))
                                await websocket.send(json.dumps({
                                    "type": "speech_end",
                                    "time": seg_end + i * chunk_sec
                                }))
                                is_speaking = False

                    if is_speaking:
                        await websocket.send(json.dumps({
                            "type": "speech_end",
                            "time": segments[-1]["end"] + i * chunk_sec
                        }))
                        is_speaking = False

    except websockets.ConnectionClosedOK:
        print("Client disconnected")
    except Exception as e:
        print("❌ خطا:", e)
        await websocket.send(json.dumps({
            "type": "error",
            "message": f"خطا در سرور: {str(e)}"
        }, ensure_ascii=False))

async def main():
    async with websockets.serve(process_audio, "127.0.0.1", 8762, max_size=104857600):
        print("🌐 WebSocket server started on ws://127.0.0.1:8762")
        await asyncio.Future()

if __name__ == "__main__":
    asyncio.run(main())
