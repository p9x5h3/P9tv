import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface HorizontalShelfProps {
  children: React.ReactNode;
  className?: string;
  scrollStepRatio?: number;
}

export function HorizontalShelf({
  children,
  className = 'gap-3.5',
  scrollStepRatio = 0.78,
}: HorizontalShelfProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const dragState = useRef({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });

  const updateScrollButtons = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    updateScrollButtons();

    const ro = new ResizeObserver(updateScrollButtons);
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }

    const raf = requestAnimationFrame(updateScrollButtons);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [children, updateScrollButtons]);

  const scrollByDirection = (dir: -1 | 1) => {
    const el = containerRef.current;
    if (!el) return;
    const distance = Math.max(260, Math.round(el.clientWidth * scrollStepRatio));
    el.scrollBy({ left: dir * distance, behavior: 'smooth' });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = containerRef.current;
    if (!el) return;
    dragState.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragState.current.active) return;
    const el = containerRef.current;
    if (!el) return;
    const dx = e.clientX - dragState.current.startX;
    if (Math.abs(dx) > 6) {
      dragState.current.moved = true;
    }
    if (dragState.current.moved) {
      el.scrollLeft = dragState.current.startScrollLeft - dx;
    }
  };

  const stopDrag = () => {
    dragState.current.active = false;
    setIsDragging(false);
    setTimeout(() => {
      dragState.current.moved = false;
    }, 50);
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragState.current.moved) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <div className="group/shelf relative">
      {canScrollLeft && (
        <button
          type="button"
          onClick={() => scrollByDirection(-1)}
          aria-label="Scroll left"
          className="tv-focusable absolute left-1 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-[#09090B]/90 text-white shadow-xl backdrop-blur-md transition-all hover:border-p9-accent hover:bg-p9-accent"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}

      <div
        ref={containerRef}
        onScroll={updateScrollButtons}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDrag}
        onMouseLeave={stopDrag}
        onClickCapture={handleClickCapture}
        className={`flex overflow-x-auto no-scrollbar pb-2 select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${className}`}
      >
        {children}
      </div>

      {canScrollRight && (
        <button
          type="button"
          onClick={() => scrollByDirection(1)}
          aria-label="Scroll right"
          className="tv-focusable absolute right-1 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-[#09090B]/90 text-white shadow-xl backdrop-blur-md transition-all hover:border-p9-accent hover:bg-p9-accent"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
