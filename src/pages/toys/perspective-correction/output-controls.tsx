import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  getDefaultOutputSize,
  getSizeError,
  parseRatio,
  type Quad,
  type Size,
} from "./geometry";

/** 像素和比例输入框都使用等宽数字。 */
const inputClass =
  "h-9 rounded-md border-border bg-background/60 px-2 font-mono text-sm text-foreground";

/** 输出设置。比例独立于已取整的像素宽高，连续编辑尺寸时不会累积误差。 */
export interface OutputSettings extends Size {
  /** 允许保留输入中的不完整比例，例如 16: */
  ratio: string;
  /** 是否在修改宽、高时联动另一边 */
  locked: boolean;
}

/** 以整数像素记录宽高比，避免截断循环小数。 */
function pixelRatio({ width, height }: Size) {
  return `${width}:${height}`;
}

/** 输入未完成时保留表单原值，预览只使用有效尺寸。 */
export function resolveOutput(quad: Quad, custom: OutputSettings | null) {
  const sizeError = custom && getSizeError(custom);
  const size = custom && !sizeError ? custom : getDefaultOutputSize(quad);
  const settings = custom ?? { ...size, ratio: pixelRatio(size), locked: true };
  const error =
    custom && !parseRatio(custom.ratio) ? "请输入正数或宽高比，如 16:9。" : sizeError;
  return { settings, size, error };
}

interface OutputControlsProps {
  /** 四点选区有效时的设置和校验结果 */
  output: ReturnType<typeof resolveOutput> | null;
  /** 传入 null 时恢复跟随选区估算 */
  onChange: (settings: OutputSettings | null) => void;
}

/** 同时支持锁定比例缩放、分别调整宽高以及直接输入宽高比。 */
export function OutputControls({ output, onChange }: OutputControlsProps) {
  const settings = output?.settings;

  function changeDimension(side: keyof Size, value: number) {
    if (!settings) {
      return;
    }
    const next = { ...settings, [side]: value };
    const ratio = parseRatio(settings.ratio);
    if (settings.locked && ratio && value > 0) {
      if (side === "width") {
        next.height = Math.max(1, Math.round(value / ratio));
      } else {
        next.width = Math.max(1, Math.round(value * ratio));
      }
    } else if (!getSizeError(next)) {
      next.ratio = pixelRatio(next);
    }
    onChange(next);
  }

  function changeRatio(text: string) {
    if (!settings) {
      return;
    }
    const ratio = parseRatio(text);
    const height =
      ratio && settings.width > 0
        ? Math.max(1, Math.round(settings.width / ratio))
        : settings.height;
    onChange({ ...settings, ratio: text, height, locked: true });
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">输出尺寸</h2>
        <Button
          variant="ghost"
          size="xs"
          disabled={!settings}
          onClick={() => onChange(null)}
        >
          <RotateCcw /> 恢复估算
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {(["width", "height"] as const).map((side) => (
          <label key={side} className="grid gap-1.5 text-xs text-muted-foreground">
            {side === "width" ? "宽度（px）" : "高度（px）"}
            <Input
              type="number"
              min={1}
              value={settings?.[side] || ""}
              disabled={!settings}
              className={inputClass}
              onChange={(event) => changeDimension(side, Number(event.target.value))}
            />
          </label>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="perspective-lock-ratio" className="text-sm">
          锁定宽高比
        </label>
        <Switch
          id="perspective-lock-ratio"
          checked={settings?.locked ?? true}
          disabled={!settings}
          onCheckedChange={(locked) => {
            if (settings) {
              onChange({ ...settings, locked });
            }
          }}
        />
      </div>
      <label className="grid gap-1.5 text-xs text-muted-foreground">
        目标比例（宽:高）
        <Input
          type="text"
          placeholder="例如 16:9 或 1.78"
          value={settings?.ratio ?? ""}
          disabled={!settings}
          className={inputClass}
          onChange={(event) => changeRatio(event.target.value)}
        />
      </label>
      {output?.error && (
        <p role="alert" className="text-xs leading-5 text-destructive">
          {output.error}
        </p>
      )}
      <p className="text-xs leading-5 text-muted-foreground">
        初始尺寸按选区边长估算。输入比例会保留宽度，关闭锁定可单独调整宽高。
      </p>
    </section>
  );
}
