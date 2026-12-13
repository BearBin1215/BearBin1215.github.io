import { useLayoutEffect, useRef, useState } from "react";

/** 同步画布的 CSS 像素尺寸，供选点坐标换算和预览投影共用。 */
export function useViewSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const element = ref.current!;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setSize(entry.contentRect);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return { ref, size };
}
