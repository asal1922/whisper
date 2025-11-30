"use client";

import React, { useEffect, useRef, useState } from "react";
import Blob from '@/components/Blob/index'
import { Canvas } from "@react-three/fiber";
type Result = {
  timestamp: string;
  language: string;
  text: string;
};

const Recorder = () => {
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const websocketRef = useRef<WebSocket | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [results, setResults] = useState<Result[]>([]);

  const appendLog = (msg: string) => {
    const timestamp = new Date().toLocaleTimeString();
    console.log(`[${timestamp}] ${msg}`);
    setLogs((prev) => [...prev, `[${timestamp}] ${msg}`]);
  };

  const startRecording = async () => {
    try {
      appendLog("⏳ درخواست دسترسی به میکروفون...");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      appendLog("🎤 دسترسی به میکروفون داده شد.");

      appendLog("🌐 اتصال به WebSocket...");
      const ws = new WebSocket("ws://127.0.0.1:8762");

      ws.onopen = () => {
        appendLog("✅ اتصال WebSocket برقرار شد.");

        const mediaRecorder = new MediaRecorder(stream, {
          mimeType: "audio/webm",
        });
        mediaRecorderRef.current = mediaRecorder;

        mediaRecorder.ondataavailable = (e) => {
          appendLog(`📦 داده صوتی دریافت شد (${e.data.size} bytes)`);

          if (e.data.size > 0) {
            const reader = new FileReader();
            reader.onloadend = () => {
              const base64 = reader.result as string;
              appendLog("📨 ارسال صدا به سرور...");
              ws.send(JSON.stringify({ audioBase64: base64 }));
              appendLog("✅ صدا ارسال شد.");
            };
            reader.readAsDataURL(e.data);
          } else {
            appendLog("⚠️ داده صوتی خالی بود.");
          }
        };

        mediaRecorder.start();
        appendLog("🎬 ضبط صدا آغاز شد.");

        intervalRef.current = setInterval(() => {
          if (mediaRecorder.state === "recording") {
            appendLog("🔁 توقف ضبط و شروع دوباره...");
            mediaRecorder.stop();
            mediaRecorder.start();
            appendLog("🎬 ضبط مجدد آغاز شد.");
          }
        }, 30_000);

        setRecording(true);
      };

      ws.onmessage = (event) => {
        appendLog(`📥 پاسخ از سرور دریافت شد.`);

        try {
          const data = JSON.parse(event.data);
          setResults((prev) => [
            ...prev,
            {
              timestamp: new Date().toLocaleTimeString(),
              language: data.language || "unknown",
              text: data.text || "-",
            },
          ]);
        } catch (error) {
          appendLog("⚠️ خطا در پردازش پاسخ سرور.");
        }
      };

      ws.onerror = (err) => {
        appendLog("❌ خطا در WebSocket");
        console.error(err);
      };

      ws.onclose = () => {
        appendLog("🔌 اتصال WebSocket بسته شد.");
      };

      websocketRef.current = ws;
    } catch (error) {
      appendLog("❌ خطا در شروع ضبط: " + (error as any).message);
      console.error(error);
    }
  };

  const stopRecording = () => {
    appendLog("⛔ توقف ضبط...");
    mediaRecorderRef.current?.stop();
    websocketRef.current?.close();
    if (intervalRef.current) clearInterval(intervalRef.current);
    setRecording(false);
    appendLog("🛑 ضبط متوقف شد.");
  };

  useEffect(() => {
    return () => {
      stopRecording();
    };
  }, []);

  return (
   
    <div className="p-2 border rounded-xl space-y-8 w-full shadow">
      <Canvas>
        <Blob />
      </Canvas>
      <button
        onClick={recording ? stopRecording : startRecording}
        className={`px-6 py-2 rounded text-white ${recording ? "bg-pink-600" : "bg-purple-400"}`}
      >
        {recording ? "توقف ضبط" : "شروع ضبط صدا"}
      </button>

      <div className="overflow-x-auto mt-6">
        <table className="min-w-full table-auto border border-gray-300 text-sm text-right">
          <thead className="bg-blue-400">
            <tr>
              <th className="border px-4 py-2">⏱️ زمان</th>
              <th className="border px-4 py-2">🌐 زبان</th>
            </tr>
          </thead>
          <tbody>
            {results.map((item, index) => (
              <tr key={index} className="odd:bg-pink-100 even:bg-purple-300 text-black">
                <td className="border px-4 py-2">{item.timestamp}</td>
                <td className="border px-4 py-2">{item.language=='unknown' ?'__':item.language}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details className="mt-4">
        <summary className="cursor-pointer font-semibold text-gray-700">📄 لاگ‌ها</summary>
        <div className="max-h-64 overflow-auto bg-gray-100 p-3 rounded text-xs font-mono whitespace-pre-wrap">
          {logs.map((log, index) => (
            <div key={index} className="text-black">{log}</div>
          ))}
        </div>
      </details>
    </div>
  );
};

export default Recorder;
