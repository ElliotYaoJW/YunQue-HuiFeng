# 云阙 · 回锋　｜　制作与致谢

[空楼闻钟](README.md) 的古城、机关与妖兽由游戏引擎在运行时构造。剑客的模型通过 Blender 制作，衣摆、发丝与持剑动作在浏览器里实时计算。

### 模型与场景

- 剑客的面部贴图基于项目的角色设定图生成，面部几何、眼睑、发束和着色细节见[剑客制作记录](hero/FaceSource.md)。
- 环境原画与纹理包含 AI 生成素材。贴图来源及制作记录见[古城环境贴图](city/prompts.md)。
- 游戏内配乐、脚步和碰撞声由项目中的乐谱与音色程序生成。宣传片使用独立配乐《钟还云阙》，以游戏的四音主题贯穿全片。

### 引擎与动作数据

Three.js 0.180.0 使用 MIT 许可证，正文随包放在 [licenses/three.txt](licenses/three.txt)，同时内嵌于两种正式版本中。

步行、慢跑与疾跑的基础数据来自 [CMU Graphics Lab Motion Capture Database](https://mocap.cs.cmu.edu/)，采用 Bruce Hahne 的 BVH 转换数据，来源为 [CMU BVH 镜像](https://github.com/una-dinosauria/cmu-mocap)。游戏中按骨长重定向、对齐支撑期并叠加朝向、上下坡、持剑和中断动作。

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
