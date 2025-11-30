import Recorder from "@/components/rr/Recorder";

export default function Home() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-r from-blue-300 via-purple-700 to-blue-400 bg-opacity-30 backdrop-blur-md p-8 text-center">
      <h1 className="text-2xl font-bold mb-4">🎙 Whisper سیستم تشخیص گفتار با 🎙</h1>
      <Recorder />
    </main>
  );
}
