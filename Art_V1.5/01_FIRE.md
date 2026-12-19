# 先做一个镜头

先检查当前游戏里火焰的色调和粗细。如果可以，取自己的杖尖火焰截图，仅截局部光效作风格参考。首尾帧用同一画幅；先生成首帧，再将首帧作为参考图编辑成尾帧。优先 16:9，固定纯黑背景。首尾图均为独立特效素材，不能带真人、魔杖或 UI。以下三段分别复制。

## 首帧 · 图像模型

A single isolated cinematic practical flame element on absolute pure black, 16:9 landscape. Locked side view. A compact asymmetric curl of white-hot amber flame just ignites at x=12%, y=50%. Its tapered tip points right. Fine copper filaments, layered translucent tongues, realistic high-speed fire photography, controlled highlights, crisp fine detail. Everything else pure black. No scenery, floor, people, wand, text, frame, flare streaks, beam or interface.

## 尾帧 · 编辑首帧

Use the reference image. Preserve the exact camera, black background, flame color and vertical centerline. The same curling flame has now surged horizontally to the right. Its leading white-hot hooked tip is at x=88%, y=50%. A broken wake of rolling amber fire tapers back toward x=12%. It narrows near the origin. Keep the brightest head and all sparks inside frame. No explosion, target, beam, new objects or camera motion.

## 中间运动 · 首尾帧视频模型

Connect these frames in one continuous locked side-on VFX plate. From the fixed ignition point at x=12%, a twisting pressurized tongue of incandescent fire rapidly unfurls to the right. One coherent leading edge moves strictly forward along the horizontal centerline, crosses the midpoint halfway through the motion, and reaches x=88% only at the end. Small turbulent vortices roll backward in the wake while the front advances. Keep a natural variation in flame width and a pure black background. No reverse, jump cuts, camera movement, impact explosion, people, text, lasers or slow fade to black.

## 生成和交付

选最短可用片长，草稿先低成本验证。没有尾帧入口时把尾帧描述放进视频提示词，只上传首帧。若模型一直在原地燃烧，直接当局部 head 素材，让渲染端插值位置。若第一帧已经覆盖整条路径，改成亮度脉冲通过已有火流。不要为追求输出恰好 150ms 多次付费，交给游戏端裁切和重采样。保存无音乐原片，优先 MP4，项目根目录 vfx-inbox/incendio_travel_v01.mp4。不要改扩展名伪装格式。

用随包 preview.html 本机载入，调起止比例、滑动进度、反向查看，观察中途火头是否真正跨越画面。黑底灰雾、边缘截断、主体反复折返或镜头推拉都应重做。拖动时间只检查构图，游戏实际速度和透明混合以最终回放为准。
