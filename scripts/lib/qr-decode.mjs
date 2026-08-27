/**
 * 从图片 buffer / URL 解码二维码文本
 */
import jsQR from "jsqr";
import { PNG } from "pngjs";
import jpeg from "jpeg-js";

function decodeBuffer(buf, fmt) {
  let data;
  let width;
  let height;
  if (fmt === "png") {
    const png = PNG.sync.read(buf);
    data = png.data;
    width = png.width;
    height = png.height;
  } else {
    const raw = jpeg.decode(buf, { useTArray: true });
    data = Buffer.from(raw.data);
    width = raw.width;
    height = raw.height;
  }
  const qr = jsQR(new Uint8ClampedArray(data), width, height);
  return qr?.data?.trim() || null;
}

/** @param {Buffer} buf @param {string} imgUrl 用于判断 png/jpeg */
export function decodeQrFromBuffer(buf, imgUrl) {
  const fmt = /png|wx_fmt=png/i.test(imgUrl) ? "png" : "jpeg";
  try {
    return decodeBuffer(buf, fmt);
  } catch {
    return null;
  }
}

/** @param {string} imgUrl @param {string} referer */
export async function decodeQrFromImageUrl(imgUrl, referer = "https://mp.weixin.qq.com/") {
  const res = await fetch(imgUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Referer: referer,
    },
    redirect: "follow",
  });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 8000) return null;
  return decodeQrFromBuffer(buf, imgUrl);
}
