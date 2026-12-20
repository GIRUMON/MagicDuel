# 素材排期与复用

首轮只做 incendio_travel。保留现有蓄力、释放、碰撞、消散。后续根据回放决定哪些局部素材值得再做。以下是 14 个候选槽位，已有合格素材直接复用。

|魔咒|候选文件名（不含扩展名）|
|---|---|
|incendio|incendio_charge、incendio_release、incendio_travel、incendio_impact、incendio_residual|
|protego|protego_open、protego_loop、protego_reflect、protego_break|
|avada|avada_charge、avada_release、avada_travel、avada_impact、avada_cancel|

## 复制模板

首帧图使用下行并替换 SUBJECT 和 START。尾帧编辑沿用首图并换 END。图生视频填 MOTION。亮色用纯黑背景，暗烟要求独立透明层或与原片逐帧对齐的遮罩。不要生成带棋盘格的假透明。

First frame: One isolated SUBJECT, START. Photoreal fine volumetric detail, side view, locked 16:9 shot, on solid pure black, no scenery, props, text, camera bloom or people.

Last frame: Edit the same plate, preserve the subject, exact scale, perspective and black background. END. Keep all details inside the frame.

Video: MOTION. Fixed side view, one continuous shot, preserve the palette and a pure black background. No camera motion, new subjects, jump cuts, geometric laser lines or text.

|用途|SUBJECT|START|END|MOTION|
|---|---|---|---|---|
|avada_travel|emerald plasma surge with braided luminous filaments|tightly coiled at (12%,50%)|a pointed front reaches (88%,50%), thin turbulent wake behind|Uncoil left to right once, crossing the middle at half time, no impact at the end|
|protego_reflect|silver blue refracted energy plume|compressed at (12%,50%)|forked silver front at (88%,50%)|A compressed wave snaps back into a twisting, fast outward surge|
|stupify|crimson and gold molten spark with a short tail|centered at (50%,50%), facing right|same size and center with a curling rim|Keep the core centered while fine gold filaments roll backward in a seamless loop|
|expelliarmus|spiralling pressure wave with an amber rim|centered, pointing right|same center and silhouette|Rotate fine threads around a stationary core, loop smoothly|
|crucio|dark ruby branching electric discharge|at (12%,50%)|connected to (88%,50%)|Fork across the frame once, no flashing background|
|protego_loop|translucent silver blue shield seen obliquely|centered upright arc|same silhouette and framing|Slow film-like ripples flow across a stationary curved membrane, seamless loop|
|episkey|soft golden motes|gathered near lower center|dispersed near top center|Spiral gently upward with no lateral translation|
|dark_mist|violet smoke mantle on a separate alpha layer|centered soft curls|same silhouette and scale|Deep soft vortices circulate around an empty center, seamless loop|

stupify 和 expelliarmus 用 head 模式，运动交给游戏端；前三种跨屏素材和 crucio 用 span。局部效果保持原位。反射可先反向复用来袭素材。人工筛选后在本地记录来源与使用许可。CC0 候选可查 Unity Labs 的 FireBall01–04、Flame02–03、DiscSmoke01，或 Effekseer EffectMaterials。需要先预览，工程文件要导出后才能直接使用。
https://unity.com/blog/engine-platform/free-vfx-image-sequences-flipbooks
https://github.com/effekseer/EffectMaterials
