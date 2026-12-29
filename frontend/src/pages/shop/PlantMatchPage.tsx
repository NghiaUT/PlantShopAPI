import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  CloudSun,
  Droplets,
  Leaf,
  PawPrint,
  ShoppingCart,
  Sparkles,
  Sun,
  SunDim,
} from 'lucide-react';
import { recommendPlants } from '../../api/catalog';
import { Badge, Button, EmptyState, Spinner } from '../../components/ui';
import { useCart } from '../../context/CartContext';
import { resolveImageUrl } from '../../lib/api-client';
import { LIGHT_LABELS, formatVnd, getApiErrorMessage } from '../../lib/format';
import { LightRequirement, type RecommendedPlant } from '../../types/api';

const LIGHT_CARDS: Array<{
  value: LightRequirement;
  title: string;
  description: string;
  icon: typeof Sun;
}> = [
  {
    value: LightRequirement.LOW_LIGHT,
    title: LIGHT_LABELS[LightRequirement.LOW_LIGHT],
    description: 'Phòng làm việc, góc phòng xa cửa sổ, ít ánh nắng trực tiếp.',
    icon: SunDim,
  },
  {
    value: LightRequirement.MEDIUM_LIGHT,
    title: LIGHT_LABELS[LightRequirement.MEDIUM_LIGHT],
    description: 'Gần cửa sổ có rèm, ánh sáng tự nhiên dịu nhẹ cả ngày.',
    icon: CloudSun,
  },
  {
    value: LightRequirement.BRIGHT_LIGHT,
    title: LIGHT_LABELS[LightRequirement.BRIGHT_LIGHT],
    description: 'Ban công, cửa kính hướng sáng, có nắng trực tiếp nhiều giờ.',
    icon: Sun,
  },
];

export function PlantMatchPage() {
  const { addItem } = useCart();

  const [lightRequirement, setLightRequirement] = useState<LightRequirement>(
    LightRequirement.MEDIUM_LIGHT,
  );
  const [hasPets, setHasPets] = useState<boolean>(false);
  const [wateringIntervalDays, setWateringIntervalDays] = useState<number>(5);

  const [results, setResults] = useState<RecommendedPlant[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());

  const handleWateringChange = (nextValue: number) => {
    if (!Number.isFinite(nextValue)) return;
    setWateringIntervalDays(Math.max(1, Math.min(30, Math.round(nextValue))));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await recommendPlants({
        lightRequirement,
        hasPets,
        wateringIntervalDays,
      });
      setResults(data.slice(0, 10));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Không thể tìm gợi ý cây phù hợp'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8 pb-10">
      <div className="rounded-3xl border border-border-warm bg-gradient-to-br from-sage-100 via-canvas to-white p-6 sm:p-8">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-forest-800 shadow-xs">
          <Sparkles className="h-3.5 w-3.5 text-forest-700" />
          Plant Match — Gợi ý cây thông minh
        </span>
        <h1 className="mt-3 text-2xl font-bold text-forest-900 sm:text-3xl">
          Tìm cây cảnh hợp với không gian & thói quen của bạn
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-stone-600">
          Chọn điều kiện ánh sáng, tình trạng thú cưng và tần suất tưới nước bạn có thể duy trì.
          Hệ thống sẽ chấm điểm và đề xuất tối đa 10 loại cây phù hợp nhất.
        </p>
      </div>

      {/* Form Quiz */}
      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-2xl border border-border-warm bg-white p-5 sm:p-7"
      >
        {/* Bước 1: Ánh sáng */}
        <div className="space-y-3">
          <label className="block text-base font-bold text-stone-900">
            1. Mức độ ánh sáng tại vị trí đặt cây
          </label>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {LIGHT_CARDS.map((card) => {
              const Icon = card.icon;
              const selected = lightRequirement === card.value;
              return (
                <button
                  key={card.value}
                  type="button"
                  onClick={() => setLightRequirement(card.value)}
                  className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all ${
                    selected
                      ? 'border-forest-800 bg-sage-100/70 ring-2 ring-forest-600/20'
                      : 'border-border-warm bg-canvas hover:border-forest-600/40 hover:bg-white'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                      selected ? 'bg-forest-900 text-white' : 'bg-white text-forest-800'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="mt-3 text-sm font-bold text-stone-900">{card.title}</span>
                  <span className="mt-1 text-xs leading-relaxed text-stone-600">
                    {card.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bước 2: Thú cưng */}
        <div className="space-y-3">
          <label className="block text-base font-bold text-stone-900">
            2. Nhà bạn có nuôi thú cưng (chó, mèo) không?
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setHasPets(true)}
              className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition-all ${
                hasPets
                  ? 'border-forest-800 bg-sage-100/70 ring-2 ring-forest-600/20'
                  : 'border-border-warm bg-canvas hover:border-forest-600/40 hover:bg-white'
              }`}
            >
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  hasPets ? 'bg-forest-900 text-white' : 'bg-white text-forest-800'
                }`}
              >
                <PawPrint className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-stone-900">Có nuôi thú cưng</p>
                <p className="text-xs text-stone-600">
                  Ưu tiên các giống cây không gây độc cho chó mèo.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setHasPets(false)}
              className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition-all ${
                !hasPets
                  ? 'border-forest-800 bg-sage-100/70 ring-2 ring-forest-600/20'
                  : 'border-border-warm bg-canvas hover:border-forest-600/40 hover:bg-white'
              }`}
            >
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  !hasPets ? 'bg-forest-900 text-white' : 'bg-white text-forest-800'
                }`}
              >
                <Leaf className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-stone-900">Không nuôi thú cưng</p>
                <p className="text-xs text-stone-600">
                  Mở rộng lựa chọn với tất cả các dòng cây cảnh đẹp.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Bước 3: Tần suất tưới */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="watering-days" className="text-base font-bold text-stone-900">
              3. Tần suất tưới cây bạn có thể đáp ứng
            </label>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sage-100 px-3 py-1 text-xs font-semibold text-forest-900">
              <Droplets className="h-3.5 w-3.5 text-forest-700" />
              Mỗi {wateringIntervalDays} ngày/lần
            </span>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              id="watering-days"
              type="range"
              min={1}
              max={30}
              value={wateringIntervalDays}
              onChange={(e) => handleWateringChange(Number(e.target.value))}
              className="h-2 w-full flex-1 cursor-pointer accent-forest-800"
            />
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={30}
                value={wateringIntervalDays}
                onChange={(e) => handleWateringChange(Number(e.target.value))}
                aria-label="Số ngày giữa các lần tưới"
                className="h-10 w-20 rounded-xl border border-border-warm bg-canvas px-3 text-center text-sm font-semibold text-stone-900 focus:border-forest-600 focus:bg-white focus:outline-none"
              />
              <span className="text-sm text-stone-600">ngày</span>
            </div>
          </div>
          <p className="text-xs text-stone-500">
            1–3 ngày: thích hợp cây ưa ẩm • 4–7 ngày: cây văn phòng phổ biến • 8–30 ngày: cây chịu
            hạn (Sen đá, Xương rồng, Lưỡi hổ...).
          </p>
        </div>

        <div className="flex justify-end pt-2">
          <Button type="submit" size="lg" variant="primary" loading={loading}>
            <Sparkles className="h-4 w-4" />
            Tìm cây phù hợp ngay
          </Button>
        </div>
      </form>

      {/* Kết quả gợi ý */}
      {loading && <Spinner label="Đang phân tích và chấm điểm các giống cây..." />}

      {!loading && error && (
        <EmptyState
          icon={<AlertTriangle className="h-6 w-6 text-red-600" />}
          title="Không thể tạo gợi ý"
          description={error}
        />
      )}

      {!loading && !error && results !== null && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-stone-900">
              Kết quả gợi ý ({results.length} cây)
            </h2>
          </div>

          {results.length === 0 ? (
            <EmptyState
              icon={<Leaf className="h-6 w-6" />}
              title="Chưa tìm thấy cây phù hợp"
              description="Bạn thử điều chỉnh lại mức ánh sáng hoặc tần suất tưới để xem thêm đề xuất nhé."
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {results.map((plant) => {
                const imgUrl = resolveImageUrl(plant.thumbnailUrl);
                const isOutOfStock = plant.stock === 0;
                return (
                  <article
                    key={plant.id}
                    className="flex flex-col overflow-hidden rounded-2xl border border-border-warm bg-white sm:flex-row"
                  >
                    <div className="relative aspect-[4/3] w-full shrink-0 bg-sage-100 sm:aspect-auto sm:w-44">
                      <Link to={`/products/${plant.id}`} className="block h-full w-full">
                        {imgUrl && !failedImages.has(imgUrl) ? (
                          <img
                            src={imgUrl}
                            alt={plant.name}
                            onError={() =>
                              setFailedImages((prev) => new Set(prev).add(imgUrl))
                            }
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-forest-700/60">
                            <Leaf className="h-10 w-10" />
                          </div>
                        )}
                      </Link>
                      <div className="absolute left-2.5 top-2.5">
                        <Badge tone="green">{plant.matchScore}/100</Badge>
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <Link
                              to={`/products/${plant.id}`}
                              className="text-base font-bold text-stone-900 hover:text-forest-800 hover:underline"
                            >
                              {plant.name}
                            </Link>
                            {plant.scientificName && (
                              <p className="text-xs italic text-stone-500">
                                {plant.scientificName}
                              </p>
                            )}
                          </div>
                          {isOutOfStock ? (
                            <Badge tone="red">Hết hàng</Badge>
                          ) : (
                            <Badge tone="neutral">Còn {plant.stock}</Badge>
                          )}
                        </div>

                        {plant.reasons.length > 0 && (
                          <ul className="space-y-1">
                            {plant.reasons.map((reason, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-1.5 text-xs text-forest-800"
                              >
                                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-600" />
                                <span>{reason}</span>
                              </li>
                            ))}
                          </ul>
                        )}

                        {plant.warnings.length > 0 && (
                          <ul className="space-y-1 rounded-xl bg-amber-50 p-2.5">
                            {plant.warnings.map((warning, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-1.5 text-xs text-amber-800"
                              >
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                                <span>{warning}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-warm/70 pt-3">
                        <span className="text-base font-bold text-forest-900">
                          {formatVnd(plant.price)}
                        </span>
                        <div className="flex items-center gap-2">
                          <Link to={`/products/${plant.id}`}>
                            <Button size="sm" variant="outline">
                              Xem chi tiết
                            </Button>
                          </Link>
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={isOutOfStock}
                            onClick={() => addItem(plant, 1)}
                          >
                            <ShoppingCart className="h-3.5 w-3.5" />
                            Thêm vào giỏ
                          </Button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
