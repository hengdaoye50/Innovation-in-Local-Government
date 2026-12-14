# 第三方资源、署名与许可范围

根目录 MIT 许可适用于本项目原创软件部分。以下资源保留各自的权利与使用条件；这些说明也适用于 `dist/` 中对应的副本和打包内容。

| 资源 | 仓库位置／用途 | 来源及条件 |
| --- | --- | --- |
| Three.js 0.180.0 | 三维场景、设备、工程模型、模型读取与导出；构建后进入 JavaScript 包 | [Three.js](https://github.com/mrdoob/three.js)，MIT，许可原文见 [licenses/Three.js-LICENSE.txt](licenses/Three.js-LICENSE.txt) |
| Vite 6.4.3 | 开发服务器与构建工具 | [Vite](https://github.com/vitejs/vite)，MIT 及其所附依赖声明，见 [licenses/Vite-LICENSE.md](licenses/Vite-LICENSE.md)；安装依赖还应保留各包自身许可 |
| OSM 河道、库湖、天津行政边界及部分地名定位 | `public/data/tianjin-water.json`、`public/data/stations.json` 及 `dist/data/` 对应文件 | © OpenStreetMap contributors，数据按 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供；[版权与署名说明](https://www.openstreetmap.org/copyright)。分发或修改数据库时遵循 ODbL 适用条款 |
| 采样高程 | `public/data/elevation.json` 及对应构建副本 | Mapzen / AWS Terrain Tiles，来源条款及署名见 [Tilezen attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) 和 [AWS 数据集页面](https://registry.opendata.aws/terrain-tiles/)；不是项目原创地形数据 |
| 原创工程模型、设备模型、SVG 与模拟动画 | `src/`、`public/models/` 及构建副本 | 原创程序化实现随项目软件按 MIT 提供；模型的近似性质和外部参考来源见方法文档 |

## 高程署名

本项目使用 Terrain Tiles 的天津及周边区域采样，保留上游全球地形来源署名：

- SRTM / GMTED2010 terrain data courtesy of the U.S. Geological Survey.
- Global ETOPO1 terrain data: U.S. National Oceanic and Atmospheric Administration. Formal credit: DOC/NOAA/NESDIS/NCEI — National Centers for Environmental Information, NESDIS, NOAA, U.S. Department of Commerce.
- Terrain Tiles / Mapzen. 数据经过区域裁切、Terrarium 解码、低分辨率采样，展示时另作高程夸张；这些修改由本项目完成，不表示源机构认可修改结果。

## 照片与报道

库坝形态观察参考了中新社佟郁的公开航拍，以及 Wikimedia Commons 上 Crucis123456 的杨庄水库照片。新闻照片和 Commons 原始照片均未随本仓库打包或嵌入展示；参考链接与原许可记录见 [docs/methods-and-sources.md](docs/methods-and-sources.md)。MIT 许可不覆盖这些外部影像，也不替代单独使用照片所需的许可。

雷达站名取自公开报道；报道没有提供精确坐标。文件中的部分坐标是同名聚落位置，不代表实装雷达位置。报道文本、完整案例报告与访谈材料不在本次软件许可范围内。

软件使用系统本地字体，不分发字体文件。未来引入其他字体、图像、地图或模型时，应另行核对其许可。
