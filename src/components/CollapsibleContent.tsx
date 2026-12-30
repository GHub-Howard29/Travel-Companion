import { useEffect, useRef, useState, type ReactNode } from "react";

interface CollapsibleContentProps {
  children: ReactNode;
  className?: string;
}

/** 三行預覽；超出時顯示展開／收合控制。 */
export const CollapsibleContent = ({ children, className = "" }: CollapsibleContentProps) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const content = contentRef.current;
    if (!content || isExpanded) return;

    let disposed = false;
    const measure = () => {
      if (disposed) return;
      setIsOverflowing(content.scrollHeight > content.clientHeight + 1);
    };
    const frame = window.requestAnimationFrame(() => {
      measure();
      window.requestAnimationFrame(measure);
    });
    const timer = window.setTimeout(measure, 150);
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    void document.fonts?.ready.then(measure);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [children, isExpanded]);

  return (
    <>
      <div
        ref={contentRef}
        className={`${className} break-words leading-relaxed ${isExpanded ? "" : "line-clamp-3"}`.trim()}
      >
        {children}
      </div>
      {isOverflowing && (
        <div className="mt-1 flex min-h-8 items-center">
          <button
            type="button"
            onClick={() => setIsExpanded((expanded) => !expanded)}
            aria-expanded={isExpanded}
            className="inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {isExpanded ? "收合" : "展開"}
          </button>
        </div>
      )}
    </>
  );
};
