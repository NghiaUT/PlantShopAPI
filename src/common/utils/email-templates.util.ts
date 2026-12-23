export const verifyEmailTemplate = (safeName: string, safeUrl: string): string => {
  const year = new Date().getFullYear();

  return `
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Xác thực email | PlantShop</title>
</head>

<body style="margin:0; padding:0; background-color:#FFFFFF; font-family:Arial, Helvetica, sans-serif; color:#1E241F;">

  <!-- Dòng xem trước trong hộp thư -->
  <div style="display:none; max-height:0; overflow:hidden; mso-hide:all;">
    Nhấn để xác thực email. Liên kết có hiệu lực trong 24 giờ.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px; text-align:left;">

          <!-- Khối đầu: thương hiệu và tiêu đề -->
          <tr>
            <td bgcolor="#1F3D2B" style="background-color:#1F3D2B; padding:28px 32px 36px; border-radius:4px 48px 0 0;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="bottom" style="padding-right:2px;">
                    <div style="width:12px; height:12px; background-color:#B7D36B; border-radius:12px 0 12px 0; font-size:0; line-height:0;">&nbsp;</div>
                  </td>
                  <td valign="bottom" style="padding-right:10px;">
                    <div style="width:18px; height:18px; background-color:#B7D36B; border-radius:0 18px 0 18px; font-size:0; line-height:0;">&nbsp;</div>
                  </td>
                  <td valign="bottom" style="font-size:18px; line-height:18px; font-weight:bold; color:#FFFFFF;">
                    PlantShop
                  </td>
                </tr>
              </table>

              <h1 style="margin:44px 0 0; font-family:'Times New Roman', Times, serif; font-size:38px; line-height:1.2; font-weight:normal; color:#FFFFFF;">
                Xác thực email<br />của bạn
              </h1>
            </td>
          </tr>

          <!-- Nội dung -->
          <tr>
            <td bgcolor="#EEF3EA" style="background-color:#EEF3EA; padding:32px;">
              <p style="margin:0 0 12px; font-size:16px; line-height:1.6;">
                Chào <strong>${safeName}</strong>,
              </p>
              <p style="margin:0 0 28px; font-size:16px; line-height:1.6;">
                Cảm ơn bạn đã đăng ký PlantShop.<br /> Xác thực email để hoàn tất tài khoản nhé.
              </p>

              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td bgcolor="#B7D36B" style="background-color:#B7D36B; border-radius:4px; mso-padding-alt:16px 32px;">
                    <a href="${safeUrl}" target="_blank" style="display:inline-block; padding:16px 32px; font-size:16px; font-weight:bold; color:#1F3D2B; text-decoration:none;">
                      Xác thực email
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:14px 0 0; font-size:13px; line-height:1.6; color:#4F5A51;">
                Liên kết hết hạn sau 24 giờ kể từ khi email được gửi.
              </p>
            </td>
          </tr>

          <!-- Phần phụ: không đóng khung -->
          <tr>
            <td style="padding:24px 32px 0; font-size:12px; line-height:1.7; color:#636B65;">
              <p style="margin:0 0 4px;">Nút không hoạt động? Dán đường dẫn này vào trình duyệt:</p>
              <p style="margin:0 0 20px; word-break:break-all;">
                <a href="${safeUrl}" target="_blank" style="color:#1F3D2B; text-decoration:underline;">${safeUrl}</a>
              </p>
              <p style="margin:0 0 20px;">
                Nếu bạn không đăng ký tài khoản, cứ bỏ qua email này. Tài khoản sẽ không được xác thực.
              </p>
              <p style="margin:0; padding-top:16px; border-top:1px solid #DCE2D9;">
                © ${year} PlantShop. Email tự động, vui lòng không trả lời.
              </p>
            </td>
          </tr>

        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>

</body>
</html>
`;
};
