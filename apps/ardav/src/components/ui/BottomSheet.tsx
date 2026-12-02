"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, type PanInfo } from "motion/react";

interface BottomSheetProps {
  children: ReactNode;
  isOpen: boolean;
  onClose?: () => void;
  className?: string;
}

const initialOffset = 200;

export function BottomSheet({ children, isOpen, onClose }: BottomSheetProps) {
  const [maxUp, setMaxUp] = useState(0);
  const [maxDown, setMaxDown] = useState(0);
  const [isClosing, setIsClosing] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const content = contentRef.current;
    if (!isOpen || !content) return;

    const updateHeight = () => {
      const contentRect = content.getBoundingClientRect();
      const contentHeight = contentRect.height + 100;
      const screenHeight = window.innerHeight ?? 0;
      const maxPossibleUp = screenHeight - contentHeight;
      setMaxUp(maxPossibleUp);
      setMaxDown(screenHeight - initialOffset);
    };

    // The content has not laid out yet on the first frame.
    const timeoutId = setTimeout(updateHeight, 50);

    const observer = new ResizeObserver(updateHeight);
    observer.observe(content);

    return () => {
      clearTimeout(timeoutId);
      observer.disconnect();
    };
  }, [isOpen]);

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => {
      setIsClosing(false);
      onClose?.();
    }, 300);
  };

  const handleDragEnd = (_event: unknown, info: PanInfo) => {
    if (info.offset.y > 150) {
      handleClose();
    }
  };

  const handleBackdropClick = () => {
    handleClose();
  };

  if (!isOpen && !isClosing) return null;

  return (
    <>
      <motion.div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40"
        initial={{ opacity: 0 }}
        animate={{ opacity: isClosing ? 0 : 1 }}
        transition={{ duration: 0.3 }}
        onClick={handleBackdropClick}
      />

      <motion.div
        className="fixed inset-x-0 bottom-0 h-screen bg-[#253047]/85 backdrop-blur-sm rounded-t-3xl shadow-[0_-16px_24px_-16px_rgba(0,0,0,0.4)] py-6 px-12 overflow-hidden z-50"
        drag="y"
        dragConstraints={{ top: maxUp, bottom: maxDown }}
        dragElastic={0.4}
        onDragEnd={handleDragEnd}
        transition={{ type: "spring", stiffness: 300, damping: 30 }}
        initial={{ y: 1000 }}
        animate={{ y: isClosing ? 1000 : maxUp }}
      >
        <div className="w-full h-8 flex justify-center cursor-grab active:cursor-grabbing">
          <div className="w-1/5 h-1.5 bg-[#000000] rounded-full" />
        </div>

        <div ref={contentRef}>{children}</div>
      </motion.div>
    </>
  );
}
