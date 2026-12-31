import fs from "node:fs";
import { execFileSync } from "node:child_process";
const root = "public/engine";
const model = root + "/whisper-tiny";
fs.mkdirSync(model + "/onnx", { recursive: true });
for (const name of [
  "config.json",
  "generation_config.json",
  "preprocessor_config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
]) {
  const target = model + "/" + name;
  if (!fs.existsSync(target))
    execFileSync(
      "curl",
      [
        "--fail",
        "-L",
        "--retry",
        "4",
        "--max-time",
        "180",
        "-o",
        target + ".part",
        "https://huggingface.co/Xenova/whisper-tiny/resolve/main/" + name,
      ],
      { stdio: "inherit" },
    );
  if (fs.existsSync(target + ".part")) fs.renameSync(target + ".part", target);
  if (name.endsWith(".json")) JSON.parse(fs.readFileSync(target));
  else if (fs.statSync(target).size < 1000000) throw Error(name);
}
const folder = "device/node_modules/onnxruntime-web/dist";
for (const name of fs.readdirSync(folder))
  if (/^ort-wasm-.*\.(wasm|mjs)$/.test(name))
    fs.copyFileSync(folder + "/" + name, root + "/" + name);
