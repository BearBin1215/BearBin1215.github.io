import { useEffect, useState, type ComponentType } from "react";
import { Link } from "react-router";
import { FileText, Hash } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { SectionTitle } from "@/components/section-title";
import { LoadingPlaceholder } from "@/components/loading-placeholder";
import { collectTags, hmrVersion, loadPosts, type BlogPostMeta } from "@/lib/blog";
import { useDocumentTitle } from "@/hooks/use-document-title";

/** 最近文章展示数量 */
const RECENT_POSTS_LIMIT = 3;

/**
 * 题记中默认可见、悬浮后淡出的原文层，
 * 淡出后不参与命中并禁用选中，保证鼠标按下时只会落在当前可见的那层
 */
const EPIGRAPH_VISIBLE_LAYER =
  "col-start-1 row-start-1 self-stretch transition-opacity duration-300 group-hover:pointer-events-none group-hover:opacity-0 group-hover:select-none group-focus-visible:pointer-events-none group-focus-visible:opacity-0 group-focus-visible:select-none";

/** 题记中默认隐藏、悬浮后淡入的翻译层。淡入后才参与命中与选中 */
const EPIGRAPH_HIDDEN_LAYER =
  "col-start-1 row-start-1 self-stretch pointer-events-none opacity-0 select-none transition-opacity duration-300 group-hover:pointer-events-auto group-hover:opacity-100 group-hover:select-text group-focus-visible:pointer-events-auto group-focus-visible:opacity-100 group-focus-visible:select-text";

/**
 * 页面题记：悬浮（或聚焦）时原文淡出、翻译淡入。
 * 原文、翻译与两组落款分别叠放在同一 grid 单元格内，切换时不产生高度跳动。
 */
function Epigraph() {
  return (
    <figure
      tabIndex={0}
      className="group border-l-2 border-primary/40 pl-3 text-sm text-muted-foreground focus-visible:outline-none"
    >
      <div className="grid">
        <p lang="de" className={EPIGRAPH_VISIBLE_LAYER}>
          Eben so wenig wie die Erkenntnis, kann die Geschichte einen vollendenden
          Abschluß finden in einem vollkommenen Idealzustand der Menschheit
        </p>
        <p className={EPIGRAPH_HIDDEN_LAYER}>
          历史同认识一样，永远不会在人类的一种完美的理想状态中最终结束。
        </p>
      </div>
      <figcaption className="mt-1 grid text-right text-xs">
        <p lang="de" className={EPIGRAPH_VISIBLE_LAYER}>
          ——Friedrich Engels, Ludwig Feuerbach und der Ausgang der klassischen deutschen
          Philosophie (1886)
        </p>
        <p className={EPIGRAPH_HIDDEN_LAYER}>
          ——恩格斯《路德维希·费尔巴哈和德国古典哲学的终结》（1886）
        </p>
      </figcaption>
    </figure>
  );
}

/** 统计卡片：图标 + 数值 + 标签 */
function StatCard({
  icon: Icon,
  value,
  label,
}: {
  icon: ComponentType<{ className?: string }>;
  value: string | number;
  label: string;
}) {
  return (
    <Card size="sm" className="group/card flex-1 gap-0">
      <CardContent className="flex items-center gap-3 py-1">
        {/* 图标容器：hover 时由 transition 平滑放大；内层图标触发 index.css 中的 animate-icon-wobble 晃动动画 */}
        <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary transition-transform duration-200 group-hover/card:scale-115">
          <Icon className="size-4.5 origin-center group-hover/card:animate-icon-wobble" />
        </div>
        <div className="min-w-0">
          <div className="text-xl leading-tight font-semibold tabular-nums">{value}</div>
          <div className="text-xs text-muted-foreground">{label}</div>
        </div>
      </CardContent>
    </Card>
  );
}

/** 最近文章卡片：日期 + 标题 + 摘要 + 标签 */
function RecentPostCard({ post }: { post: BlogPostMeta }) {
  return (
    <Link
      to={post.slug}
      className="group block rounded-lg border bg-card/60 p-4 transition-colors hover:border-primary/40 hover:bg-card/80"
    >
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <time dateTime={post.date} className="tabular-nums">
          {post.date}
        </time>
        {post.tags && post.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {post.tags.map((tag) => (
              <span
                key={tag}
                className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
      <h3 className="mt-1.5 font-medium text-foreground transition-colors group-hover:text-primary">
        {post.title}
      </h3>
      {post.excerpt && (
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{post.excerpt}</p>
      )}
    </Link>
  );
}

/** /blog 默认入口页：展示博客总览统计与最近文章 */
function BlogOverview() {
  const [posts, setPosts] = useState<BlogPostMeta[] | null>(null);
  useDocumentTitle("杂记");

  useEffect(() => {
    let mounted = true;
    loadPosts().then((all) => {
      if (mounted) {
        setPosts(all);
      }
    });
    return () => {
      mounted = false;
    };
    // hmrVersion 为 HMR 热更新哨兵，规则无法识别其用途，见 @/lib/blog 注释
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [hmrVersion]);

  if (posts === null) {
    return <LoadingPlaceholder spinnerSize="size-8" className="py-16" />;
  }

  /** 文章为空时的友好提示 */
  if (posts.length === 0) {
    return (
      <div className="mx-auto max-w-4xl py-16 text-center">
        <p className="text-muted-foreground">还没有文章，敬请期待。</p>
      </div>
    );
  }

  const tags = collectTags(posts);
  const recentPosts = posts.slice(0, RECENT_POSTS_LIMIT);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">杂记</h1>
        <Epigraph />
      </header>

      <section className="flex flex-col gap-3 sm:flex-row sm:gap-4">
        <StatCard icon={FileText} value={posts.length} label="篇文章" />
        <StatCard icon={Hash} value={tags.length} label="个标签" />
      </section>

      <section className="space-y-3">
        <SectionTitle variant="accent">最近</SectionTitle>
        <div className="space-y-2">
          {recentPosts.map((post) => (
            <RecentPostCard key={post.slug} post={post} />
          ))}
        </div>
      </section>
    </div>
  );
}

export default BlogOverview;
