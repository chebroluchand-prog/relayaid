import { GoogleGenAI } from "@google/genai";
console.log("Trying without key...");
try {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  console.log("Success");
} catch(e) {
  console.error("Error:", e);
}
