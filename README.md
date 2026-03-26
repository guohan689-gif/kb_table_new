# 知识库智能填表系统

## 功能特点

1. ✅ 新建知识库
2. ✅ 上传文件（PDF、图片、Word）
3. ✅ 自动解析文件（OCR + 文本提取）
4. ✅ 不展示结构化信息（只保存原始文本）
5. ✅ 勾选知识库后才能填表
6. ✅ 上传 Word 表单
7. ✅ 使用 .NET OpenXML SDK 填写
8. ✅ AI 润色原始文本（不总结）
9. ✅ 返回下载链接

## 技术栈

- **前端**: 原生 HTML + CSS + JavaScript
- **后端**: Node.js + Express
- **Word 填写**: .NET OpenXML SDK
- **表格解析**: TextIn API
- **OCR**: 百度 OCR API
- **AI**: OpenAI API (GPT-4o-mini)

## 安装依赖

```bash
cd kb_table
npm install express cors multer axios form-data pdf-parse mammoth dotenv
```

## 启动服务

```bash
node server.js
```

然后打开浏览器访问 `http://localhost:3000`

## 使用流程

### 1. 创建知识库
- 输入知识库名称
- 点击"新建知识库"

### 2. 上传文件
- 选择知识库（勾选）
- 点击或拖拽文件上传
- 系统自动解析文件内容

### 3. 智能填表
- 确保已选择知识库且有文件
- 点击"智能填表"按钮
- 上传 Word 表单
- 等待处理完成
- 下载填写好的表单

## 数据流

```
用户上传文件
    ↓
解析文件（OCR/PDF/Word）
    ↓
保存原始文本（不总结）
    ↓
用户上传 Word 表单
    ↓
TextIn 解析表格结构
    ↓
AI 从原始文本中提取并润色
    ↓
.NET OpenXML SDK 填写
    ↓
返回下载链接
```

## AI 提示词策略

**关键点**：
- ✅ 使用原始文本，不用总结
- ✅ AI 只做"润色"，不做"总结"
- ✅ 保留详细信息
- ✅ 适当格式化

**示例**：
```
原始文本: "字节跳动 产品运营 2023.12-2024.03 负责抖音电商产品的用户增长..."
AI 润色: "2023.12-2024.03 字节跳动 产品运营\n负责抖音电商产品的用户增长..."
```

## 与之前方案的区别

| 特性 | 之前 (ima_copy) | 现在 (kb_table) |
|------|----------------|----------------|
| 界面 | 复杂 | 简洁 |
| 结构化展示 | ✅ 有 | ❌ 无 |
| 数据处理 | AI 总结 | 原始文本 + 润色 |
| 知识库管理 | localStorage | localStorage |
| Word 填写 | .NET | .NET |
| 代码量 | 多 | 少 |

## 配置

确保 `.env` 文件包含：

```bash
# AI API
OPENAI_API_KEY=your_key
OPENAI_BASE_URL=https://api.whatai.cc/v1
OPENAI_MODEL=gpt-4o-mini

# TextIn API
TEXTIN_APP_ID=your_app_id
TEXTIN_SECRET_CODE=your_secret

# 百度 OCR
BAIDU_OCR_API_KEY=your_key
BAIDU_OCR_SECRET_KEY=your_secret

# Word 填写方案
WORD_FILL_METHOD=dotnet
```

## 文件结构

```
kb_table/
├── index.html          # 前端页面
├── app.js             # 前端逻辑
├── server.js          # 后端服务
├── README.md          # 说明文档
└── package.json       # 依赖配置
```

## 注意事项

1. 需要先启动 `ima_copy` 中的 .NET WordFiller 项目
2. 确保端口 3000 未被占用
3. 知识库数据保存在浏览器 localStorage
4. 文件解析依赖外部 API（TextIn、百度 OCR）

## 优势

1. **简洁**: 去掉了不必要的结构化展示
2. **准确**: 使用原始文本，信息不丢失
3. **高效**: .NET OpenXML SDK 保证填写质量
4. **灵活**: AI 润色而非总结，保留细节
# kb_table_new
