import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";

/** 已通过解码和尺寸检查的本地图片。 */
export interface SourceImage {
  /** 原始文件名 */
  name: string;
  /** 已完成解码的本地图片 */
  image: HTMLImageElement;
}

/** 只取第一张图片，忽略文本和其他附件。 */
function firstImage(files: FileList) {
  return Array.from(files).find((file) => file.type.startsWith("image/"));
}

/** 文件选择、拖入和粘贴共用解码流程，只接受最后一次选择的结果。 */
export function useSourceImage() {
  const [source, setSource] = useState<SourceImage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const pending = useRef<HTMLImageElement | null>(null);

  const load = useCallback(async (file: File | undefined) => {
    if (!file) {
      pending.current = null;
      setLoading(false);
      setError("请选择图片文件。");
      return;
    }
    const image = new Image();
    image.src = URL.createObjectURL(file);
    pending.current = image;
    setError("");
    setLoading(true);
    // 零尺寸 SVG 也可能解码成功，不能让它替换正在编辑的图片。
    const valid = await image.decode().then(
      () => image.naturalWidth > 0 && image.naturalHeight > 0,
      () => false,
    );
    const current = pending.current === image;
    if (current) {
      pending.current = null;
      setLoading(false);
    }
    if (!current || !valid) {
      URL.revokeObjectURL(image.src);
      if (current) {
        setError("这张图片无法读取，请更换图片或转换格式。");
      }
      return;
    }
    setSource({ image, name: file.name });
  }, []);

  useEffect(
    () => () => {
      if (source) {
        URL.revokeObjectURL(source.image.src);
      }
    },
    [source],
  );

  useEffect(() => {
    function paste(event: ClipboardEvent) {
      const file = event.clipboardData && firstImage(event.clipboardData.files);
      if (file) {
        event.preventDefault();
        void load(file);
      }
    }
    function dragOver(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDragging(true);
      }
    }
    function dragLeave(event: DragEvent) {
      if (!event.relatedTarget) {
        setDragging(false);
      }
    }
    function drop(event: DragEvent) {
      setDragging(false);
      if (!event.dataTransfer?.files.length) {
        return;
      }
      event.preventDefault();
      void load(firstImage(event.dataTransfer.files));
    }
    window.addEventListener("paste", paste);
    window.addEventListener("dragover", dragOver);
    window.addEventListener("dragleave", dragLeave);
    window.addEventListener("drop", drop);
    return () => {
      pending.current = null;
      window.removeEventListener("paste", paste);
      window.removeEventListener("dragover", dragOver);
      window.removeEventListener("dragleave", dragLeave);
      window.removeEventListener("drop", drop);
    };
  }, [load]);

  /** 读取后清空文件输入，允许重新选择同一个文件。 */
  function onFileChange({ currentTarget }: ChangeEvent<HTMLInputElement>) {
    if (currentTarget.files?.length) {
      void load(firstImage(currentTarget.files));
    }
    currentTarget.value = "";
  }

  return { source, onFileChange, error, loading, dragging };
}
