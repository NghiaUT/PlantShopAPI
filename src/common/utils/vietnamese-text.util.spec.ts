import { normalizeVietnameseText, slugifyVietnamese } from './vietnamese-text.util';

describe('vietnamese-text.util (T-108)', () => {
  describe('normalizeVietnameseText', () => {
    it.each([
      {
        name: 'bỏ toàn bộ dấu tiếng Việt và chuyển về chữ thường',
        input: 'Cây Nội Thất',
        expected: 'cay noi that',
      },
      {
        name: 'chuyển chính xác cả "đ" và "Đ" thành "d" (ADR-012)',
        input: 'Đất Đỏ & Đường',
        expected: 'dat do & duong',
      },
      {
        name: 'trim và gom nhiều khoảng trắng liên tiếp thành 1 khoảng trắng',
        input: '  Cây   Cảnh   Văn Phòng  ',
        expected: 'cay canh van phong',
      },
      {
        name: 'giữ nguyên chữ cái ASCII và chữ số',
        input: 'Sen Da 123',
        expected: 'sen da 123',
      },
    ])('nên $name', ({ input, expected }) => {
      expect(normalizeVietnameseText(input)).toBe(expected);
    });
  });

  describe('slugifyVietnamese', () => {
    it.each([
      {
        name: 'tạo slug kebab-case từ tên danh mục tiếng Việt có dấu (BR-008)',
        input: 'Cây Nội Thất',
        expected: 'cay-noi-that',
      },
      {
        name: 'chuyển "Cây Để Bàn & Văn Phòng" thành "cay-de-ban-van-phong"',
        input: 'Cây Để Bàn & Văn Phòng',
        expected: 'cay-de-ban-van-phong',
      },
      {
        name: 'xử lý chữ "Đ" hoa ở đầu chuỗi và nhiều dấu cách',
        input: 'Đất   Trồng   Cây',
        expected: 'dat-trong-cay',
      },
      {
        name: 'loại bỏ ký tự đặc biệt và không để dư dấu "-" ở đầu/cuối',
        input: '---Cây @#$ Mini!!!---',
        expected: 'cay-mini',
      },
      {
        name: 'trả về chuỗi rỗng khi đầu vào rỗng',
        input: '',
        expected: '',
      },
      {
        name: 'trả về chuỗi rỗng khi đầu vào chỉ gồm khoảng trắng',
        input: '   ',
        expected: '',
      },
      {
        name: 'trả về chuỗi rỗng khi đầu vào chỉ gồm ký tự đặc biệt',
        input: '!!!@@@',
        expected: '',
      },
    ])('nên $name', ({ input, expected }) => {
      expect(slugifyVietnamese(input)).toBe(expected);
    });
  });
});
