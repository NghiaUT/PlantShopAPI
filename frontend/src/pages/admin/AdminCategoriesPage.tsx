import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FolderTree, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  createCategory,
  deleteCategory,
  getAdminCategories,
  updateCategory,
} from '../../api/admin';
import { Badge, Button, EmptyState, Modal, Spinner } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { formatDateTime, getApiErrorMessage } from '../../lib/format';
import type { Category } from '../../types/api';

export function AdminCategoriesPage() {
  const { showToast } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Delete confirm modal state
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchCategories = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getAdminCategories();
      setCategories(data);
    } catch (err) {
      setLoadError(getApiErrorMessage(err, 'Không thể tải danh sách danh mục.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCategories();
  }, [fetchCategories]);

  const openCreateModal = () => {
    setEditingCategory(null);
    setName('');
    setIsActive(true);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (category: Category) => {
    setEditingCategory(category);
    setName(category.name);
    setIsActive(category.isActive);
    setFormError(null);
    setFormOpen(true);
  };

  const closeFormModal = () => {
    if (submitting) return;
    setFormOpen(false);
    setEditingCategory(null);
    setFormError(null);
  };

  const handleSubmitForm = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Vui lòng nhập tên danh mục.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      if (editingCategory) {
        await updateCategory(editingCategory.id, {
          name: trimmedName,
          isActive,
        });
        showToast({
          type: 'success',
          title: 'Cập nhật danh mục thành công',
          description: `Đã lưu thay đổi cho "${trimmedName}".`,
        });
      } else {
        await createCategory({
          name: trimmedName,
          isActive,
        });
        showToast({
          type: 'success',
          title: 'Tạo danh mục thành công',
          description: `Đã thêm danh mục "${trimmedName}".`,
        });
      }
      setFormOpen(false);
      setEditingCategory(null);
      await fetchCategories();
    } catch (err) {
      const message = getApiErrorMessage(err, 'Không thể lưu danh mục.');
      setFormError(message);
      showToast({
        type: 'error',
        title: editingCategory ? 'Cập nhật thất bại' : 'Tạo danh mục thất bại',
        description: message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openDeleteModal = (category: Category) => {
    setDeletingCategory(category);
    setDeleteError(null);
  };

  const closeDeleteModal = () => {
    if (deleting) return;
    setDeletingCategory(null);
    setDeleteError(null);
  };

  const handleConfirmDelete = async () => {
    if (!deletingCategory) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteCategory(deletingCategory.id);
      showToast({
        type: 'success',
        title: 'Đã xóa danh mục',
        description: `Danh mục "${deletingCategory.name}" đã được xóa.`,
      });
      setDeletingCategory(null);
      await fetchCategories();
    } catch (err) {
      const message = getApiErrorMessage(err, 'Không thể xóa danh mục.');
      setDeleteError(message);
      showToast({
        type: 'error',
        title: 'Không thể xóa danh mục',
        description: message,
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-forest-900">Quản lý danh mục</h1>
          <p className="mt-1 text-sm text-stone-600">
            Tổ chức nhóm sản phẩm cây cảnh, chậu, đất trồng và vật tư chăm sóc.
          </p>
        </div>
        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          Tạo danh mục
        </Button>
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{loadError}</span>
          <Button variant="outline" size="sm" onClick={() => void fetchCategories()}>
            Thử lại
          </Button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-border-warm bg-white">
          <Spinner label="Đang tải danh mục..." />
        </div>
      ) : categories.length === 0 ? (
        <EmptyState
          icon={<FolderTree className="h-6 w-6" />}
          title="Chưa có danh mục nào"
          description="Hãy tạo danh mục đầu tiên để phân loại sản phẩm trong cửa hàng."
          action={
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Tạo danh mục
            </Button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border-warm bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border-warm text-left text-sm">
              <thead className="bg-stone-50/80 text-xs font-semibold uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="px-5 py-3.5">Tên danh mục</th>
                  <th className="px-5 py-3.5">Slug</th>
                  <th className="px-5 py-3.5">Trạng thái</th>
                  <th className="px-5 py-3.5">Ngày tạo</th>
                  <th className="px-5 py-3.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-warm">
                {categories.map((category) => (
                  <tr key={category.id} className="transition-colors hover:bg-stone-50/60">
                    <td className="px-5 py-3.5 font-medium text-stone-900">{category.name}</td>
                    <td className="px-5 py-3.5">
                      <code className="rounded-md bg-stone-100 px-2 py-0.5 text-xs text-stone-700">
                        {category.slug}
                      </code>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge tone={category.isActive ? 'green' : 'neutral'}>
                        {category.isActive ? 'Đang hiển thị' : 'Đang ẩn'}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-stone-600">
                      {category.createdAt ? formatDateTime(category.createdAt) : '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditModal(category)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Sửa
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          onClick={() => openDeleteModal(category)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Xóa
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Tạo / Sửa danh mục */}
      <Modal
        open={formOpen}
        onClose={closeFormModal}
        title={editingCategory ? 'Chỉnh sửa danh mục' : 'Tạo danh mục mới'}
        subtitle={
          editingCategory
            ? 'Đổi tên danh mục sẽ tự động cập nhật đường dẫn (slug).'
            : 'Slug sẽ được hệ thống tự động tạo từ tên danh mục.'
        }
        footer={
          <>
            <Button variant="outline" onClick={closeFormModal} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" form="admin-category-form" loading={submitting}>
              {editingCategory ? 'Lưu thay đổi' : 'Tạo danh mục'}
            </Button>
          </>
        }
      >
        <form id="admin-category-form" onSubmit={(e) => void handleSubmitForm(e)} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="category-name" className="block text-sm font-medium text-stone-800">
              Tên danh mục <span className="text-red-600">*</span>
            </label>
            <input
              id="category-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Cây để bàn"
              maxLength={100}
              required
              className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border-warm bg-stone-50/70 px-3.5 py-3">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-forest-900 focus:ring-forest-700"
            />
            <div>
              <span className="block text-sm font-medium text-stone-900">Hiển thị danh mục</span>
              <span className="block text-xs text-stone-500">
                Cho phép khách hàng nhìn thấy và lọc theo danh mục này trên trang bán hàng.
              </span>
            </div>
          </label>
        </form>
      </Modal>

      {/* Modal Xác nhận xóa */}
      <Modal
        open={Boolean(deletingCategory)}
        onClose={closeDeleteModal}
        title="Xác nhận xóa danh mục"
        subtitle="Thao tác này không thể hoàn tác."
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={closeDeleteModal} disabled={deleting}>
              Đóng
            </Button>
            <Button variant="danger" onClick={() => void handleConfirmDelete()} loading={deleting}>
              Xác nhận xóa
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-stone-700">
          {deleteError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {deleteError}
            </div>
          )}
          <p>
            Bạn có chắc chắn muốn xóa danh mục{' '}
            <span className="font-semibold text-stone-900">"{deletingCategory?.name}"</span>?
          </p>
          <p className="text-xs text-stone-500">
            Lưu ý: Nếu danh mục vẫn đang được gán cho sản phẩm, hệ thống sẽ từ chối xóa để bảo toàn
            dữ liệu.
          </p>
        </div>
      </Modal>
    </div>
  );
}
