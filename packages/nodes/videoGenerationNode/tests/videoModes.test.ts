import { describe, expect, test } from "bun:test";
import { chooseVideoMode, matchesVideoMode } from "../src/videoModes";

const modes = ["text", "singleImage", "startFrameOptional", ["imageReference:7"]];

describe("tự chọn chế độ video theo tham chiếu, không yêu cầu cấu hình", () => {
  test("văn bản thuần không gửi chế độ ảnh", () => {
    expect(chooseVideoMode(modes, { image: 0, video: 0, audio: 0 })).toBe("text");
  });

  test("một ảnh ưu tiên ảnh tham chiếu, không ép thành khung cuối", () => {
    expect(chooseVideoMode(modes, { image: 1, video: 0, audio: 0 })).toBe("singleImage");
  });

  test("hai ảnh dùng tham chiếu nhiều ảnh, không ép khung đầu/cuối", () => {
    expect(chooseVideoMode(modes, { image: 2, video: 0, audio: 0 })).toEqual(["imageReference:7"]);
  });

  test("không bỏ qua video hoặc audio nếu provider chỉ hỗ trợ ảnh", () => {
    expect(chooseVideoMode(modes, { image: 1, video: 1, audio: 0 })).toBeUndefined();
    expect(chooseVideoMode(modes, { image: 1, video: 0, audio: 1 })).toBeUndefined();
  });

  test("không vượt số lượng tham chiếu do provider khai báo", () => {
    expect(matchesVideoMode(["imageReference:7"], { image: 7, video: 0, audio: 0 })).toBe(true);
    expect(chooseVideoMode(modes, { image: 8, video: 0, audio: 0 })).toBeUndefined();
  });
});
