import explosionUrl from "@/assets/gif-detonator/explosion.gif";
import { decodeGif, type DecodedGif } from "./decode";

/**
 * 爆炸素材取自公有领域的 Trinity 核试验影片，已预先剪到火球绽放成
 * 蘑菇云的片段（影片开头过曝一片白，结尾切换到另一个更暗的镜头），
 * 并预先加速到约 1.5 倍。未处理的原始影片保存在仓库之外。
 */
const EXPLOSION_MAX_WIDTH = 2048;

/** 加载中的爆炸素材，成功后复用，失败后置空以便重试 */
let explosionPromise: Promise<DecodedGif> | null = null;

/**
 * 加载并解码爆炸片段，结果在页面生命周期内缓存。
 * 解码后的帧是整画布 RGBA，后续由 `fillBox` 缩放到源片尺寸。
 */
export function loadExplosion(): Promise<DecodedGif> {
  explosionPromise ??= decodeExplosion().catch((error: unknown) => {
    explosionPromise = null;
    throw error;
  });
  return explosionPromise;
}

async function decodeExplosion(): Promise<DecodedGif> {
  const response = await fetch(explosionUrl);
  if (!response.ok) {
    throw new Error("爆炸素材加载失败，请刷新页面重试。");
  }
  return decodeGif(await response.arrayBuffer(), EXPLOSION_MAX_WIDTH);
}
