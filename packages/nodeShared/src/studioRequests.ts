export function describeStudioError(message?: string, status?: number, kind: "text" | "media" = "media") {
  const text = typeof message === "string" ? message.trim() : "";
  const nested = /^([0-9]{3}):\s*(\{.{1,2000}\})$/s.exec(text);
  if (nested) {
    try {
      const parsed = JSON.parse(nested[2]!) as { message?: unknown; error?: { message?: unknown } };
      const detail = parsed.error?.message ?? parsed.message;
      return describeStudioError(typeof detail === "string" ? detail.slice(0, 1000) : undefined, Number(nested[1]), kind);
    } catch { return "Dịch vụ chưa hoàn thành yêu cầu. Hãy thử lại sau."; }
  }
  if (/hạn mức|quota|insufficient.{0,20}(credits|balance)|额度|余额/i.test(text)) return "Đã hết hạn mức. Hãy kiểm tra tài khoản rồi thử lại.";
  if (status === 429 || /rate limit|too many|hàng chờ đầy|频率/i.test(text)) return "Dịch vụ đang giới hạn lượt dùng. Hãy chờ một chút hoặc kiểm tra hạn mức tài khoản.";
  if (/参考素材上传未确认|reference.*upload.*not.confirmed/i.test(text)) return "Ảnh tham chiếu chưa được nhận. Hãy kiểm tra ảnh rồi thử lại.";
  if (/ProxyError|账号代理请求失败/i.test(text)) return "Dịch vụ tạo nội dung mất kết nối. Hãy kiểm tra tài khoản dùng để kết nối rồi thử lại.";
  if (status === 401 || /\b(?:invalid|missing|incorrect|no)\s+(?:an?\s+)?api[ -]?key\b|unauthorized|từ chối xác thực|认证失败|未登录/i.test(text)) {
    return kind === "text"
      ? "Nhà cung cấp từ chối xác thực mô hình. Hãy kiểm tra khóa hoặc header của nhà cung cấp trong Cài đặt AI văn bản."
      : "Kết nối chưa được xác thực. Hãy kiểm tra khóa hoặc header của nhà cung cấp trong Cài đặt AI ảnh và video.";
  }
  if (status === 403 || /\bforbidden\b|từ chối quyền sử dụng/i.test(text)) {
    return "Tài khoản kết nối không có quyền dùng mô hình này. Hãy kiểm tra quyền tại nhà cung cấp hoặc chọn mô hình khác.";
  }
  if (status === 413) return "Tệp quá lớn. Hãy chọn tệp nhỏ hơn rồi thử lại.";
  if (status === 415) return "Định dạng tệp chưa được hỗ trợ. Hãy chọn tệp khác.";
  if (/thêm nhà cung cấp|找不到供应商|供应商不存在/i.test(text)) return kind === "text"
    ? "Chưa có nhà cung cấp cho mô hình này. Hãy kiểm tra Cài đặt AI văn bản."
    : "Chưa có nhà cung cấp cho mô hình này. Hãy kiểm tra Cài đặt AI ảnh và video.";
  if (/chưa có biên nhận gửi tới AI/i.test(text)) return text;
  if (status === 404 && kind === "text") return "Nhà cung cấp không tìm thấy mô hình hoặc đường dẫn tạo nội dung. Hãy kiểm tra mô hình, địa chỉ và giao thức đã chọn.";
  if (status === 404 || /生成任务不存在|ENOENT/.test(text)) return "Chưa tìm thấy biên nhận tác vụ. Hãy làm mới trạng thái trước khi gửi lại.";
  if (status === 408 || /timed? ?out|quá thời gian|timeout|network.?error|failed to fetch/i.test(text)) return "Kết nối phản hồi chậm. Hãy kiểm tra mạng rồi thử lại.";
  if (/参数错误|Invalid input|invalid argument|invalid request/i.test(text)) {
    return "Nội dung hoặc định dạng chưa phù hợp. Hãy kiểm tra ý tưởng và tư liệu rồi thử lại.";
  }
  // Giữ hướng dẫn tiếng Việt do ứng dụng tạo. Phản hồi thô có thể chứa chi tiết của nhà cung cấp.
  if (text.length <= 1000 && /[àáảãạăâđêôơưÀÁẢÃẠĂÂĐÊÔƠƯếềễệấầậờởợướừựịỉỷỹí]/i.test(text)
    && !/[{}<>]|https?:\/\/|\bHTTP\s*\d|\bBearer\b|[\p{Script=Han}]/u.test(text)) return text;
  if (status === 400 || status === 422) return "Nội dung hoặc định dạng chưa phù hợp. Hãy kiểm tra ý tưởng và tư liệu rồi thử lại.";
  if (status && status >= 500) return "Dịch vụ chưa hoàn thành yêu cầu. Hãy thử lại sau.";
  return "Chưa hoàn thành được thao tác. Hãy kiểm tra kết nối rồi thử lại.";
}
