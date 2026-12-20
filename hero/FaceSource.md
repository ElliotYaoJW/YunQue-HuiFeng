# 剑客的面部与头发

面部材质使用工程中的 `hero/FaceJian.png`，分辨率 1254 × 1254。参考用户提供的原创角色设定图左侧特写，通过内置 image_gen 生成正面皮肤纹理原片。构建和游戏运行都不需要再次生成图片。

## 模型结构

`face.py` 根据头部截面、颧骨、眉弓、鼻尖、鼻翼、唇峰、下颌角和耳轮建出几何表面。正面皮肤经配准投射到头模，侧面用颞部延拓，眼睑与面部材质引用同一张图。眼睑的 Half、Closed 形态沿眼球表面闭合，睫毛参与这两个形态。面部的 Resolve 形态在战斗中让眉心和唇角收紧。眼裂内左右各有一片带曲率的眼表，随眼睑收拢。实机使用有限范围的虹膜偏转，模型没有完整眼球和独立眼球骨骼。

`game/cornea.ts` 在眼表上计算虹膜纤维、瞳孔、外环、眼白、睑缘泪液和角膜高光。眼表高光随观看角度变化，瞳孔随注视方向变化。`game/gaze.ts` 处理待机观察、锁定目标与轻微的上下睑联动。放松时先换视线，停留片刻才转头。游戏把敌人位置变换到头部空间，限制眼睛可以转动的角度，避免目标跑到身后时瞳孔滑出眼角。

`game/complexion.ts` 在加载时生成可平铺的微表面纹理。面颊、鼻梁、额头、嘴唇和眼皮的颜色与反射强度分别调节。近处可见毛孔、细纹和唇纹，远处使用多级纹理过滤。逆光透出的暖色是着色器估算，模型不做皮肤内部的光线追踪。

`portrait.py` 以头骨切面、发际和马尾拱顶定义梳理路径，再生成主体发束、细发片和边缘飞发。`game/hair.ts` 沿每束头发的 UV 构建梳理方向，蒙皮时一并变换。发束内的细丝、边缘透明度与两层反光结合，形成从分缝到马尾的光泽变化。`game/film.ts` 在景深处理中保留边缘细丝的覆盖率，缓解浅色天空前的碎边。`game/head-motion.ts` 以头部朝向变化和升降速度驱动鬓发、马尾、两条发带和小铜铃。文件内的 Blender 网格保留原始几何，浏览器的细发透明度与材质高光由游戏着色器生成。姿态由游戏代码驱动。

## 生成用的完整提示词

```text
Use case: identity-preserve
Asset type: square skin color texture source for an artist sculpting an original 3D game character. One single frontal head closeup. Image 1 is the identity and style reference. Match the specific young adult Chinese swordswoman at the FAR LEFT of the reference. Imagine we moved the camera exactly in front of THAT face. Retain that exact adult face shape, ethnicity, angular cheek planes and beautiful, focused, cool, self-possessed expression. Maintain her low-set rich nearly black straight sword-like brows, rising a little towards the ends, the naturally shaded upper eyelids of long, elegant, sharp dark brown almond eyes looking directly ahead, small brown beauty mark below the outer corner of her anatomical right eye, straight defined nose, and sculpted cupid's bow with closed natural dusky rose terracotta lips at rest, corners level. Chin fine but solid. Realistic warm light beige natural skin with faint peach cheeks and subtle pore detail. Keep the highly polished realistic AAA cinematic game rendering style of this specific character. No smiling, no exaggerated angry scowl, no childlike doll features, no glamour makeup, no glossy lip tint.
This is a texture reference so change the camera to an exactly frontal, perfectly level and centered orthographic-like 200mm portrait; nose and mouth precisely at horizontal center, both ears visible, chin neither tilted down nor raised. Very tight square crop from just above her hairline to just below chin, ears just inside edges, face fills almost the entire frame. ALL hair swept completely back with no strands whatsoever on face, forehead, sides, ears or temples. Soft perfectly even ambient lighting from front and both sides, shadowless flat diffuse studio light, no cast shadows, no directional highlights or rim lighting on the skin, keep the local details of her face beautifully crisp. Neutral medium beige background. No outfit, no accessories, no other character, no reference sheet, absolutely no labels or text.
```
