import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Leaf, ShoppingCart, Star } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { resolveImageUrl } from '../../lib/api-client';
import { formatVnd } from '../../lib/format';
import type { PublicProductListItem } from '../../types/api';
import { Badge, Button, ProductTypeBadge } from '../ui';

interface ProductCardProps {
  product: PublicProductListItem;
  isWishlisted?: boolean;
  onToggleWishlist?: (productId: string) => void;
  wishlistBusy?: boolean;
}

export function ProductCard({
  product,
  isWishlisted = false,
  onToggleWishlist,
  wishlistBusy = false,
}: ProductCardProps) {
  const { addItem } = useCart();
  const [imgError, setImgError] = useState(false);

  const imageUrl = resolveImageUrl(product.thumbnailUrl);
  const isOutOfStock = product.stock === 0;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border-warm bg-white transition-shadow hover:shadow-md">
      <div className="relative aspect-[4/3] overflow-hidden bg-sage-100">
        <Link to={`/products/${product.id}`} className="block h-full w-full">
          {imageUrl && !imgError ? (
            <img
              src={imageUrl}
              alt={product.name}
              onError={() => setImgError(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              loading="lazy"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-forest-700/60">
              <Leaf className="h-12 w-12" />
            </div>
          )}
        </Link>

        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
          <ProductTypeBadge type={product.productType} />
          {isOutOfStock && <Badge tone="red">Hết hàng</Badge>}
        </div>

        {onToggleWishlist && (
          <button
            type="button"
            disabled={wishlistBusy}
            onClick={() => onToggleWishlist(product.id)}
            aria-label={isWishlisted ? 'Bỏ khỏi danh sách yêu thích' : 'Thêm vào danh sách yêu thích'}
            className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-border-warm bg-white/90 text-stone-600 shadow-sm backdrop-blur-sm transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Heart
              className={`h-4 w-4 transition-colors ${
                isWishlisted ? 'fill-red-500 text-red-500' : 'text-stone-600'
              }`}
            />
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex-1">
          <Link
            to={`/products/${product.id}`}
            className="line-clamp-2 text-base font-semibold leading-snug text-stone-900 transition-colors hover:text-forest-800"
          >
            {product.name}
          </Link>

          {product.scientificName && (
            <p className="mt-0.5 line-clamp-1 text-xs italic text-stone-500">
              {product.scientificName}
            </p>
          )}

          <div className="mt-2 flex items-center gap-1.5 text-xs text-stone-600">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            <span className="font-semibold text-stone-800">{product.avgRating.toFixed(1)}</span>
            <span className="text-stone-400">({product.ratingCount})</span>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border-warm/70 pt-3">
          <span className="text-base font-bold text-forest-900">{formatVnd(product.price)}</span>
          <Button
            size="sm"
            variant={isOutOfStock ? 'outline' : 'primary'}
            disabled={isOutOfStock}
            onClick={() => addItem(product, 1)}
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            {isOutOfStock ? 'Hết hàng' : 'Thêm vào giỏ'}
          </Button>
        </div>
      </div>
    </article>
  );
}
