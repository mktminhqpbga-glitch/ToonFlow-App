import { markMessages } from "@toonflow/i18n/vue";

export const cameraAnglePresets = markMessages({
  auto: { label: "自动识别", description: "根据每个镜头中可见的线索，判断景别、拍摄角度和运镜。" },
  eyeLevel: { label: "平视", description: "摄影机与主体视线大致齐平，正面或侧面的空间关系较自然。" },
  lowAngle: { label: "仰拍", description: "摄影机低于主体并向上拍摄，常能看到主体下方或地平线上方的背景。" },
  highAngle: { label: "俯拍", description: "摄影机高于主体并向下拍摄，但画面方向不一定垂直于地面。" },
  overhead: { label: "垂直俯视", description: "摄影机几乎垂直向下拍摄，常能看到主体和周围空间的平面布局。" },
  dutchAngle: { label: "荷兰角", description: "摄影机沿镜头轴线倾斜，地平线或原本垂直的参照物在画面中变斜。" },
  pointOfView: { label: "主观镜头", description: "画面模拟角色所见；视线关系、动作或衔接镜头能帮助确认是谁的视角。" },
  overShoulder: { label: "过肩镜头", description: "前景保留近处人物的肩膀或头部轮廓，镜头主要看向另一位主体。" },
});

export type CameraAnglePreset = keyof typeof cameraAnglePresets;

export function isCameraAnglePreset(value: unknown): value is CameraAnglePreset {
  return typeof value === "string" && Object.hasOwn(cameraAnglePresets, value);
}

const referenceAngles: Record<Exclude<CameraAnglePreset, "auto">, string> = {
  eyeLevel: "góc ngang tầm mắt (eye level)",
  lowAngle: "góc thấp nhìn lên (low angle)",
  highAngle: "góc cao nhìn xuống (high angle)",
  overhead: "góc từ trên nhìn thẳng xuống (overhead)",
  dutchAngle: "góc nghiêng trục máy (Dutch angle)",
  pointOfView: "góc nhìn nhân vật (POV)",
  overShoulder: "góc qua vai (over-the-shoulder)",
};

export function cameraAngleGuide(preset: CameraAnglePreset) {
  const guide = "Ưu tiên mô tả cách quay trong từng cảnh. Phân biệt cỡ cảnh (toàn, trung, cận, đặc tả), góc nhìn (vị trí, hướng hoặc độ nghiêng của máy) và chuyển động máy. Nếu có thể, nêu một dấu hiệu nhìn thấy được trong description để giải thích góc máy. Chỉ phân biệt pan, tilt, dolly, zoom hoặc tracking khi các khung hình cho đủ bằng chứng. Dùng 'Không thể xác định' cho yếu tố không quan sát được.";
  if (preset === "auto") return guide;
  return `${guide} Người dùng chọn ${referenceAngles[preset]} làm góc tham chiếu. Chỉ gán góc này nếu có dấu hiệu phù hợp trong cảnh. Nếu góc thực tế khác hoặc chưa xác định được, mô tả kết quả đó dựa trên hình ảnh.`;
}
