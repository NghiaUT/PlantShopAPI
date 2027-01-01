import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Leaf, Sparkles, Sprout, Truck } from 'lucide-react';
import { getCategories, getProducts } from '../../api/catalog';
import { ProductCard } from '../../components/product/ProductCard';
import { Button, EmptyState, Spinner } from '../../components/ui';
import { getApiErrorMessage } from '../../lib/format';
import type { Category, PublicProductListItem } from '../../types/api';

const HIGHLIGHTS = [
  {
    icon: Sparkles,
    title: 'Gợi ý cây theo không gian',
    description:
      'Trả lời nhanh 3 câu hỏi về ánh sáng, thú cưng và lịch tưới để tìm giống cây phù hợp nhất với ngôi nhà của bạn.',
  },
  {
    icon: Sprout,
    title: 'Tích điểm Green Points',
    description:
      'Nhận điểm thưởng sau mỗi đơn giao thành công và dùng điểm để giảm giá trực tiếp cho lần mua sắm tiếp theo.',
  },
  {
    icon: Truck,
    title: 'Miễn phí giao hàng từ 500.000đ',
    description:
      'Đóng gói chống sốc chuyên biệt cho cây xanh, bảo vệ bầu rễ và tán lá nguyên vẹn khi đến tay bạn.',
  },
];

export function HomePage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<PublicProductListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [cats, productRes] = await Promise.all([
          getCategories(),
          getProducts({ sort: 'newest', limit: 8, page: 1 }),
        ]);
        if (!active) return;
        setCategories(cats.filter((cat) => cat.isActive));
        setProducts(productRes.items);
      } catch (err) {
        if (!active) return;
        setError(getApiErrorMessage(err, 'Không thể tải dữ liệu trang chủ'));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-12 pb-8">
      {/* Hero Botanical */}
      <section className="relative overflow-hidden rounded-3xl border border-border-warm bg-gradient-to-br from-sage-100 via-canvas to-sage-200/70 px-6 py-12 sm:px-10 sm:py-16">
        <div className="relative z-10 max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-forest-600/20 bg-white/80 px-3 py-1 text-xs font-semibold text-forest-800 backdrop-blur-sm">
            <Leaf className="h-3.5 w-3.5 text-forest-700" />
            Không gian xanh tối giản cho mọi góc nhà
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-forest-900 sm:text-5xl sm:leading-[1.15]">
            Mang thiên nhiên dịu lành vào nhịp sống mỗi ngày
          </h1>
          <p className="mt-4 text-base leading-relaxed text-stone-700 sm:text-lg">
            Tuyển chọn cây cảnh khỏe mạnh, chậu gốm tối giản và giá thể chuẩn từng loài — kèm công
            cụ gợi ý thông minh giúp người mới bắt đầu cũng dễ dàng chăm cây xanh tốt.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/products">
              <Button size="lg" variant="primary">
                Khám phá sản phẩm
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/plant-match">
              <Button size="lg" variant="secondary">
                <Sparkles className="h-4 w-4" />
                Tìm cây hợp không gian
              </Button>
            </Link>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 -right-10 hidden h-64 w-64 rounded-full bg-sage-200/60 blur-2xl md:block"
        />
      </section>

      {/* Dải danh mục */}
      {categories.length > 0 && (
        <section aria-labelledby="home-categories-heading" className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 id="home-categories-heading" className="text-xl font-bold text-stone-900">
              Danh mục nổi bật
            </h2>
            <Link
              to="/products"
              className="text-sm font-medium text-forest-800 hover:text-forest-900 hover:underline"
            >
              Xem tất cả
            </Link>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {categories.map((category) => (
              <Link
                key={category.id}
                to={`/products?categoryId=${encodeURIComponent(category.id)}`}
                className="inline-flex items-center gap-2 rounded-full border border-border-warm bg-white px-4 py-2 text-sm font-medium text-stone-800 transition-colors hover:border-forest-600/40 hover:bg-sage-100 hover:text-forest-900"
              >
                <Leaf className="h-3.5 w-3.5 text-forest-700" />
                {category.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Lưới 8 sản phẩm mới nhất */}
      <section aria-labelledby="home-latest-heading" className="space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 id="home-latest-heading" className="text-2xl font-bold text-stone-900">
              Sản phẩm mới nhất
            </h2>
            <p className="mt-1 text-sm text-stone-500">
              Cây cảnh và phụ kiện vừa cập bến tại vườn ươm PlantShop
            </p>
          </div>
          <Link
            to="/products?sort=newest"
            className="inline-flex items-center gap-1 text-sm font-semibold text-forest-800 hover:text-forest-900"
          >
            Xem thêm
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {loading ? (
          <Spinner label="Đang tải sản phẩm mới nhất..." />
        ) : error ? (
          <EmptyState
            icon={<Leaf className="h-6 w-6" />}
            title="Không thể tải sản phẩm"
            description={error}
          />
        ) : products.length === 0 ? (
          <EmptyState
            icon={<Leaf className="h-6 w-6" />}
            title="Chưa có sản phẩm nào"
            description="Vườn ươm đang cập nhật thêm sản phẩm mới. Bạn vui lòng quay lại sau nhé."
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      {/* Dải thông tin 3 ưu điểm */}
      <section aria-label="Ưu điểm của PlantShop" className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {HIGHLIGHTS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-2xl border border-border-warm bg-white p-6 transition-shadow hover:shadow-sm"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sage-100 text-forest-800">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-bold text-stone-900">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{item.description}</p>
            </div>
          );
        })}
      </section>
    </div>
  );
}
