import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import {
  createProduct,
  getAdminProductDetail,
  updateProduct,
  uploadProductImage,
} from '../../api/admin';
import { Button, Modal, Spinner } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { resolveImageUrl } from '../../lib/api-client';
import {
  CARE_LEVEL_LABELS,
  LIGHT_LABELS,
  PRODUCT_SIZE_LABELS,
  PRODUCT_TYPE_LABELS,
  SOIL_TYPE_LABELS,
  getApiErrorMessage,
} from '../../lib/format';
import {
  CareLevel,
  LightRequirement,
  ProductSize,
  ProductType,
  SoilType,
  type Category,
  type CreateProductPayload,
  type UpdateProductPayload,
  type UploadedImage,
} from '../../types/api';

interface AdminProductFormModalProps {
  open: boolean;
  onClose: () => void;
  productId: string | null;
  categories: Category[];
  onSaved: () => void;
}

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES = 10;
const MAX_CARE_TIPS = 20;

export function AdminProductFormModal({
  open,
  onClose,
  productId,
  categories,
  onSaved,
}: AdminProductFormModalProps) {
  const isEditMode = Boolean(productId);
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [loadingDetail, setLoadingDetail] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Base fields
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [productType, setProductType] = useState<ProductType>(ProductType.PLANT);
  const [price, setPrice] = useState('150000');
  const [isActive, setIsActive] = useState(true);
  const [images, setImages] = useState<UploadedImage[]>([]);

  // Dynamic attributes (BR-009)
  const [size, setSize] = useState<ProductSize>(ProductSize.MEDIUM);
  const [soilType, setSoilType] = useState<SoilType>(SoilType.WELL_DRAINING);
  const [lightRequirement, setLightRequirement] = useState<LightRequirement>(
    LightRequirement.MEDIUM_LIGHT,
  );
  const [wateringIntervalDays, setWateringIntervalDays] = useState('7');
  const [careLevel, setCareLevel] = useState<CareLevel>(CareLevel.EASY);
  const [isPetFriendly, setIsPetFriendly] = useState(true);
  const [scientificName, setScientificName] = useState('');
  const [toxicityNote, setToxicityNote] = useState('');
  const [careTips, setCareTips] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setFormError(null);

    if (!productId) {
      setCategoryId(categories[0]?.id ?? '');
      setName('');
      setDescription('');
      setProductType(ProductType.PLANT);
      setPrice('150000');
      setIsActive(true);
      setImages([]);
      setSize(ProductSize.MEDIUM);
      setSoilType(SoilType.WELL_DRAINING);
      setLightRequirement(LightRequirement.MEDIUM_LIGHT);
      setWateringIntervalDays('7');
      setCareLevel(CareLevel.EASY);
      setIsPetFriendly(true);
      setScientificName('');
      setToxicityNote('');
      setCareTips([]);
      setLoadingDetail(false);
      return;
    }

    let cancelled = false;
    setLoadingDetail(true);
    getAdminProductDetail(productId)
      .then((detail) => {
        if (cancelled) return;
        setCategoryId(detail.categoryId);
        setName(detail.name);
        setDescription(detail.description);
        setProductType(detail.productType);
        setPrice(String(detail.price));
        setIsActive(detail.isActive);
        setImages(
          [...detail.images]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((img) => ({ key: img.key, url: img.url })),
        );
        setSize(detail.size ?? ProductSize.MEDIUM);
        setSoilType(detail.soilType ?? SoilType.WELL_DRAINING);
        setLightRequirement(detail.lightRequirement ?? LightRequirement.MEDIUM_LIGHT);
        setWateringIntervalDays(
          detail.wateringIntervalDays !== null ? String(detail.wateringIntervalDays) : '7',
        );
        setCareLevel(detail.careLevel ?? CareLevel.EASY);
        setIsPetFriendly(detail.isPetFriendly ?? true);
        setScientificName(detail.scientificName ?? '');
        setToxicityNote(detail.toxicityNote ?? '');
        setCareTips(detail.careTips ?? []);
      })
      .catch((err) => {
        if (cancelled) return;
        setFormError(getApiErrorMessage(err, 'Không thể tải thông tin sản phẩm.'));
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, productId, categories]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = '';

    if (images.length + files.length > MAX_IMAGES) {
      setFormError(`Mỗi sản phẩm chỉ được tối đa ${MAX_IMAGES} ảnh.`);
      return;
    }

    for (const file of files) {
      if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        setFormError(`Tệp "${file.name}" không hợp lệ. Chỉ chấp nhận JPEG, PNG hoặc WebP.`);
        return;
      }
      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        setFormError(`Tệp "${file.name}" vượt quá giới hạn 5MB.`);
        return;
      }
    }

    setUploading(true);
    setFormError(null);
    try {
      const uploadedList: UploadedImage[] = [];
      for (const file of files) {
        const uploaded = await uploadProductImage(file);
        uploadedList.push(uploaded);
      }
      setImages((prev) => {
        const existingKeys = new Set(prev.map((item) => item.key));
        const uniqueNew = uploadedList.filter((item) => !existingKeys.has(item.key));
        return [...prev, ...uniqueNew].slice(0, MAX_IMAGES);
      });
    } catch (err) {
      const message = getApiErrorMessage(err, 'Tải ảnh lên thất bại.');
      setFormError(message);
      showToast({ type: 'error', title: 'Lỗi tải ảnh', description: message });
    } finally {
      setUploading(false);
    }
  };

  const moveImage = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= images.length) return;
    setImages((prev) => {
      const next = [...prev];
      const current = next[index];
      next[index] = next[targetIndex];
      next[targetIndex] = current;
      return next;
    });
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, idx) => idx !== index));
  };

  const addCareTip = () => {
    if (careTips.length >= MAX_CARE_TIPS) return;
    setCareTips((prev) => [...prev, '']);
  };

  const updateCareTip = (index: number, value: string) => {
    setCareTips((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  };

  const removeCareTip = (index: number) => {
    setCareTips((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    if (!categoryId) {
      setFormError('Vui lòng chọn danh mục sản phẩm.');
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Vui lòng nhập tên sản phẩm.');
      return;
    }

    const trimmedDescription = description.trim();
    if (!trimmedDescription) {
      setFormError('Vui lòng nhập mô tả sản phẩm.');
      return;
    }

    const parsedPrice = Number(price);
    if (!Number.isInteger(parsedPrice) || parsedPrice < 1000 || parsedPrice > 50_000_000) {
      setFormError('Giá sản phẩm phải là số nguyên từ 1.000 ₫ đến 50.000.000 ₫.');
      return;
    }

    if (images.length < 1 || images.length > MAX_IMAGES) {
      setFormError('Sản phẩm phải có từ 1 đến 10 ảnh.');
      return;
    }

    let parsedWatering: number | undefined;
    if (productType === ProductType.PLANT) {
      parsedWatering = Number(wateringIntervalDays);
      if (!Number.isInteger(parsedWatering) || parsedWatering < 1 || parsedWatering > 30) {
        setFormError('Chu kỳ tưới nước của cây phải là số nguyên từ 1 đến 30 ngày.');
        return;
      }
    }

    const cleanedCareTips = careTips
      .map((tip) => tip.trim())
      .filter((tip) => tip.length > 0)
      .slice(0, MAX_CARE_TIPS);

    // Chỉ đính kèm các trường thuộc tính áp dụng cho productType đang chọn (BR-009)
    // Không bao giờ gửi stock trong cả Tạo mới lẫn Sửa
    const sharedFields: Omit<CreateProductPayload, 'productType'> = {
      categoryId,
      name: trimmedName,
      description: trimmedDescription,
      price: parsedPrice,
      imageKeys: images.map((img) => img.key),
      isActive,
    };

    if (productType === ProductType.PLANT) {
      sharedFields.size = size;
      sharedFields.soilType = soilType;
      sharedFields.lightRequirement = lightRequirement;
      sharedFields.wateringIntervalDays = parsedWatering;
      sharedFields.careLevel = careLevel;
      sharedFields.isPetFriendly = isPetFriendly;
      sharedFields.scientificName = scientificName.trim() || null;
      sharedFields.toxicityNote = toxicityNote.trim() || null;
      sharedFields.careTips = cleanedCareTips;
    } else if (productType === ProductType.POT) {
      sharedFields.size = size;
    } else if (productType === ProductType.SOIL_FERTILIZER) {
      sharedFields.soilType = soilType;
    } else if (productType === ProductType.MEDICINE) {
      sharedFields.toxicityNote = toxicityNote.trim() || null;
    }

    setSubmitting(true);
    try {
      if (isEditMode && productId) {
        // Ở chế độ Sửa: KHÔNG gửi productType trong UpdateProductPayload
        const updatePayload: UpdateProductPayload = sharedFields;
        await updateProduct(productId, updatePayload);
        showToast({
          type: 'success',
          title: 'Cập nhật sản phẩm thành công',
          description: `Đã lưu thông tin "${trimmedName}".`,
        });
      } else {
        const createPayload: CreateProductPayload = {
          ...sharedFields,
          productType,
        };
        await createProduct(createPayload);
        showToast({
          type: 'success',
          title: 'Tạo sản phẩm thành công',
          description: `Đã thêm "${trimmedName}" (tồn kho ban đầu = 0).`,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      const message = getApiErrorMessage(err, 'Không thể lưu sản phẩm.');
      setFormError(message);
      showToast({
        type: 'error',
        title: isEditMode ? 'Cập nhật thất bại' : 'Tạo sản phẩm thất bại',
        description: message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting && !uploading) onClose();
      }}
      title={isEditMode ? 'Chỉnh sửa sản phẩm' : 'Tạo sản phẩm mới'}
      subtitle={
        isEditMode
          ? 'Loại sản phẩm được khóa để bảo toàn cấu trúc thuộc tính. Điều chỉnh tồn kho ở nút ± Kho.'
          : 'Sản phẩm mới được khởi tạo với tồn kho = 0. Sau khi tạo hãy nhập kho để mở bán.'
      }
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={submitting || uploading || loadingDetail}
          >
            Hủy
          </Button>
          <Button
            type="submit"
            form="admin-product-form"
            loading={submitting}
            disabled={loadingDetail || uploading}
          >
            {isEditMode ? 'Lưu thay đổi' : 'Tạo sản phẩm'}
          </Button>
        </>
      }
    >
      {loadingDetail ? (
        <Spinner label="Đang tải thông tin sản phẩm..." />
      ) : (
        <form id="admin-product-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {formError}
            </div>
          )}

          {/* Thông tin cơ bản */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="prod-name" className="block text-sm font-medium text-stone-800">
                Tên sản phẩm <span className="text-red-600">*</span>
              </label>
              <input
                id="prod-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Cây Trầu Bà Thanh Xuân"
                required
                className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
              />
            </div>

            <div>
              <label htmlFor="prod-category" className="block text-sm font-medium text-stone-800">
                Danh mục <span className="text-red-600">*</span>
              </label>
              <select
                id="prod-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
                className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
              >
                <option value="">-- Chọn danh mục --</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                    {!cat.isActive ? ' (Đang ẩn)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prod-type" className="block text-sm font-medium text-stone-800">
                Loại sản phẩm <span className="text-red-600">*</span>
              </label>
              <select
                id="prod-type"
                value={productType}
                onChange={(e) => setProductType(e.target.value as ProductType)}
                disabled={isEditMode}
                className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-500 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
              >
                {Object.values(ProductType).map((type) => (
                  <option key={type} value={type}>
                    {PRODUCT_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prod-price" className="block text-sm font-medium text-stone-800">
                Giá bán (VNĐ) <span className="text-red-600">*</span>
              </label>
              <input
                id="prod-price"
                type="number"
                min={1000}
                max={50000000}
                step={1000}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
                className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
              />
            </div>

            <div className="flex items-end">
              <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border-warm bg-stone-50/70 px-3.5 py-2.5">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300 text-forest-900 focus:ring-forest-700"
                />
                <span className="text-sm font-medium text-stone-900">
                  Đang mở bán (Hiển thị trên storefront)
                </span>
              </label>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="prod-desc" className="block text-sm font-medium text-stone-800">
                Mô tả sản phẩm <span className="text-red-600">*</span>
              </label>
              <textarea
                id="prod-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Mô tả chi tiết đặc điểm, công dụng, kích thước..."
                required
                className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
              />
            </div>
          </div>

          {/* Quản lý ảnh (1-10 ảnh) */}
          <div className="space-y-3 rounded-2xl border border-border-warm bg-stone-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-stone-900">
                  Hình ảnh sản phẩm ({images.length}/{MAX_IMAGES}) <span className="text-red-600">*</span>
                </h3>
                <p className="text-xs text-stone-500">
                  Hỗ trợ JPEG, PNG, WebP (tối đa 5MB/ảnh). Ảnh đầu tiên là ảnh đại diện.
                </p>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={uploading}
                  disabled={images.length >= MAX_IMAGES}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" />
                  Chọn ảnh tải lên
                </Button>
              </div>
            </div>

            {images.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-warm bg-white py-6 text-center text-xs text-stone-500">
                Chưa có ảnh nào. Vui lòng tải lên ít nhất 1 ảnh.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
                {images.map((img, idx) => (
                  <div
                    key={img.key}
                    className="group relative overflow-hidden rounded-xl border border-border-warm bg-white p-1.5"
                  >
                    <div className="relative aspect-square overflow-hidden rounded-lg bg-stone-100">
                      <img
                        src={resolveImageUrl(img.url) ?? ''}
                        alt={`Ảnh ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      {idx === 0 && (
                        <span className="absolute left-1.5 top-1.5 rounded bg-forest-900/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Chính
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeImage(idx)}
                        aria-label="Xóa ảnh"
                        className="absolute right-1.5 top-1.5 rounded-full bg-white/90 p-1 text-red-600 shadow hover:bg-red-50"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveImage(idx, -1)}
                        aria-label="Di chuyển sang trái"
                        className="flex flex-1 items-center justify-center rounded-md border border-border-warm py-1 text-stone-600 hover:bg-stone-100 disabled:opacity-35"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="px-1 text-[11px] font-medium text-stone-500">#{idx + 1}</span>
                      <button
                        type="button"
                        disabled={idx === images.length - 1}
                        onClick={() => moveImage(idx, 1)}
                        aria-label="Di chuyển sang phải"
                        className="flex flex-1 items-center justify-center rounded-md border border-border-warm py-1 text-stone-600 hover:bg-stone-100 disabled:opacity-35"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Thuộc tính động theo BR-009 */}
          <div className="space-y-4 rounded-2xl border border-border-warm bg-sage-100/35 p-4">
            <div>
              <h3 className="text-sm font-semibold text-forest-900">
                Thuộc tính chuyên biệt ({PRODUCT_TYPE_LABELS[productType]})
              </h3>
              <p className="text-xs text-stone-600">
                Các trường hiển thị tương ứng theo loại sản phẩm đã chọn.
              </p>
            </div>

            {productType === ProductType.PLANT && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="plant-size" className="block text-sm font-medium text-stone-800">
                    Kích thước <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="plant-size"
                    value={size}
                    onChange={(e) => setSize(e.target.value as ProductSize)}
                    className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  >
                    {Object.values(ProductSize).map((val) => (
                      <option key={val} value={val}>
                        {PRODUCT_SIZE_LABELS[val]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="plant-soil" className="block text-sm font-medium text-stone-800">
                    Loại đất phù hợp <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="plant-soil"
                    value={soilType}
                    onChange={(e) => setSoilType(e.target.value as SoilType)}
                    className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  >
                    {Object.values(SoilType).map((val) => (
                      <option key={val} value={val}>
                        {SOIL_TYPE_LABELS[val]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="plant-light" className="block text-sm font-medium text-stone-800">
                    Nhu cầu ánh sáng <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="plant-light"
                    value={lightRequirement}
                    onChange={(e) => setLightRequirement(e.target.value as LightRequirement)}
                    className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  >
                    {Object.values(LightRequirement).map((val) => (
                      <option key={val} value={val}>
                        {LIGHT_LABELS[val]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="plant-care" className="block text-sm font-medium text-stone-800">
                    Độ khó chăm sóc <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="plant-care"
                    value={careLevel}
                    onChange={(e) => setCareLevel(e.target.value as CareLevel)}
                    className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  >
                    {Object.values(CareLevel).map((val) => (
                      <option key={val} value={val}>
                        {CARE_LEVEL_LABELS[val]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="plant-watering" className="block text-sm font-medium text-stone-800">
                    Chu kỳ tưới nước (1–30 ngày) <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="plant-watering"
                    type="number"
                    min={1}
                    max={30}
                    value={wateringIntervalDays}
                    onChange={(e) => setWateringIntervalDays(e.target.value)}
                    required
                    className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  />
                </div>

                <div className="flex items-end">
                  <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border-warm bg-white px-3.5 py-2.5">
                    <input
                      type="checkbox"
                      checked={isPetFriendly}
                      onChange={(e) => setIsPetFriendly(e.target.checked)}
                      className="h-4 w-4 rounded border-stone-300 text-forest-900 focus:ring-forest-700"
                    />
                    <span className="text-sm font-medium text-stone-800">
                      An toàn cho thú cưng (Pet-friendly)
                    </span>
                  </label>
                </div>

                <div>
                  <label htmlFor="plant-sci" className="block text-sm font-medium text-stone-800">
                    Tên khoa học (tùy chọn)
                  </label>
                  <input
                    id="plant-sci"
                    type="text"
                    value={scientificName}
                    onChange={(e) => setScientificName(e.target.value)}
                    placeholder="Ví dụ: Monstera deliciosa"
                    className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="plant-toxicity" className="block text-sm font-medium text-stone-800">
                    Lưu ý độc tính (tùy chọn)
                  </label>
                  <input
                    id="plant-toxicity"
                    type="text"
                    value={toxicityNote}
                    onChange={(e) => setToxicityNote(e.target.value)}
                    placeholder="Ví dụ: Nhựa cây có thể gây kích ứng nhẹ nếu nuốt phải"
                    className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-medium text-stone-800">
                      Mẹo chăm sóc ({careTips.length}/{MAX_CARE_TIPS})
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={careTips.length >= MAX_CARE_TIPS}
                      onClick={addCareTip}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Thêm mẹo
                    </Button>
                  </div>
                  {careTips.length === 0 ? (
                    <p className="text-xs text-stone-500">
                      Chưa có mẹo chăm sóc. Nhấn &ldquo;Thêm mẹo&rdquo; để bổ sung hướng dẫn cho khách.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {careTips.map((tip, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={tip}
                            onChange={(e) => updateCareTip(idx, e.target.value)}
                            placeholder={`Mẹo #${idx + 1}: Ví dụ: Lau lá định kỳ bằng khăn ẩm...`}
                            className="flex-1 rounded-xl border border-border-warm bg-white px-3 py-2 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => removeCareTip(idx)}
                            aria-label="Xóa mẹo chăm sóc"
                            className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {productType === ProductType.POT && (
              <div>
                <label htmlFor="pot-size" className="block text-sm font-medium text-stone-800">
                  Kích thước chậu <span className="text-red-600">*</span>
                </label>
                <select
                  id="pot-size"
                  value={size}
                  onChange={(e) => setSize(e.target.value as ProductSize)}
                  className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none sm:max-w-xs"
                >
                  {Object.values(ProductSize).map((val) => (
                    <option key={val} value={val}>
                      {PRODUCT_SIZE_LABELS[val]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {productType === ProductType.SOIL_FERTILIZER && (
              <div>
                <label htmlFor="soil-type" className="block text-sm font-medium text-stone-800">
                  Loại đất / Giá thể <span className="text-red-600">*</span>
                </label>
                <select
                  id="soil-type"
                  value={soilType}
                  onChange={(e) => setSoilType(e.target.value as SoilType)}
                  className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none sm:max-w-xs"
                >
                  {Object.values(SoilType).map((val) => (
                    <option key={val} value={val}>
                      {SOIL_TYPE_LABELS[val]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {productType === ProductType.MEDICINE && (
              <div>
                <label htmlFor="med-toxicity" className="block text-sm font-medium text-stone-800">
                  Lưu ý sử dụng / Độc tính (tùy chọn)
                </label>
                <input
                  id="med-toxicity"
                  type="text"
                  value={toxicityNote}
                  onChange={(e) => setToxicityNote(e.target.value)}
                  placeholder="Ví dụ: Đeo găng tay khi pha chế, tránh xa tầm tay trẻ em"
                  className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                />
              </div>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
