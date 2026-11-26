const sizeClasses = {
  sm: "text-sm",
  md: "text-lg",
  lg: "text-3xl",
} as const;

export function RatingStars({
  value,
  size = "md",
  className = "",
}: {
  value: number;
  size?: keyof typeof sizeClasses;
  className?: string;
}) {
  const rating = Number.isFinite(value) ? Math.min(5, Math.max(0, value)) : 0;

  return (
    <span
      role="img"
      aria-label={`${rating.toFixed(1)} de 5 estrelas`}
      className={`rating-stars inline-flex items-center gap-0.5 ${sizeClasses[size]} ${className}`}
    >
      {Array.from({ length: 5 }, (_, index) => {
        const fill = Math.min(1, Math.max(0, rating - index)) * 100;
        return (
          <span key={index} aria-hidden="true" className="rating-star">
            <span className="rating-star-empty">☆</span>
            {fill > 0 && (
              <span className="rating-star-fill" style={{ width: `${fill}%` }}>
                ★
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

export function RatingInput({
  value,
  onChange,
  size = "lg",
  disabled = false,
  label = "Sua nota",
}: {
  value: number;
  onChange: (value: number) => void;
  size?: keyof typeof sizeClasses;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`rating-input ${sizeClasses[size]}`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          aria-label={`${star} ${star === 1 ? "estrela" : "estrelas"}`}
          aria-pressed={star === value}
          disabled={disabled}
          onClick={() => onChange(star)}
          className="rating-input-star"
        >
          {star <= value ? "★" : "☆"}
        </button>
      ))}
    </div>
  );
}
