"use client";

import { cn } from "../../lib/utils.js";

const moviePlaceholder = "/movie-placeholder.jpg";

interface MovieCardProps {
  title: string;
  description?: string;
  duration?: string;
  category?: string;
  source?: string;
  compact?: boolean;
  ageRating?: string;
  imageUrl?: string;
  onClick?: () => void;
}

const getAgeBadgeColor = (rating: string): string => {
  const age = parseInt(rating);
  if (age >= 18) return 'bg-red-700 text-white';
  if (age >= 16) return 'bg-red-600 text-white';
  if (age >= 12) return 'bg-yellow-500 text-black';
  return 'bg-green-600 text-white';
};

export const MovieCard = ({
  title,
  description,
  duration,
  category,
  source,
  compact = false,
  ageRating,
  imageUrl,
  onClick,
}: MovieCardProps) => {
  if (compact) {
    const posterSrc = imageUrl || moviePlaceholder;

    return (
      <button
        onClick={onClick}
        className={cn(
          "relative w-full aspect-[3/4] rounded-lg bg-movie-card group shrink-0 overflow-hidden",
          onClick ? "cursor-pointer" : "cursor-default"
        )}
        type="button"
      >
        <img
          src={posterSrc}
          alt={`${title} Cover`}
          className="absolute inset-0 h-full w-full object-cover"
          loading="lazy"
          decoding="async"
        />

        <div className="absolute rounded-b-lg inset-0 bg-linear-to-t from-movie-overlay/90 via-movie-overlay/50 to-transparent" />

        <h4 className="absolute bottom-0 left-0 right-0 p-3 text-white text-sm mb-1 line-clamp-2">
          {title}
        </h4>

        {ageRating && (
          <span className={cn(
            "absolute top-2 right-2 inline-block px-2 py-0.5 text-xs font-bold rounded-[0.25rem] shadow-md",
            getAgeBadgeColor(ageRating)
          )}>
            {ageRating}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="bg-card rounded-lg overflow-hidden shadow-xs border border-border">
      <div 
        className="aspect-video bg-movie-card relative"
        style={
          imageUrl
            ? { backgroundImage: `url(${imageUrl})`, backgroundSize: "cover", backgroundPosition: "center" }
            : undefined
        }
      >
        <div className="absolute inset-0 bg-linear-to-t from-movie-overlay/80 to-transparent" />
        {source && (
          <span className="absolute top-2 right-2 px-2 py-1 bg-primary text-primary-foreground text-xs font-medium rounded-[0.25rem]">
            {source}
          </span>
        )}
      </div>
      <div className="p-4">
        {category && <span className="text-xs font-medium text-primary mb-1 block">{category}</span>}
        <h3 className="font-bold text-foreground mb-2">{title}</h3>
        {description && <p className="text-sm text-muted-foreground mb-3">{description}</p>}
        {duration && <span className="text-xs text-muted-foreground">{duration}</span>}
      </div>
    </div>
  );
};
