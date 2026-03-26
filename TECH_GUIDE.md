# 知识库智能填表系统 - 技术实现指南

## 📋 目录
1. [技术架构](#技术架构)
2. [核心技术实现](#核心技术实现)
3. [部署教程](#部署教程)

---

## 🏗️ 技术架构

### 整体流程
```
用户上传文件 → 服务器存储 → OCR/PDF解析 → 存储原始文本
                                                    ↓
用户上传Word表单 → .NET提取表格结构 → AI分析匹配 → .NET填写 → 下载
```

### 技术栈
- **前端**: HTML + JavaScript (原生)
- **后端**: Node.js + Express
- **文件解析**: 
  - PDF: pdf-parse
  - 图片: 百度OCR + GPT Vision (备用)
  - Word: mammoth
- **表格处理**: .NET 6.0 + OpenXML SDK
- **AI**: OpenAI GPT-4
- **存储**: 文件系统 + JSON

---

## 🔧 核心技术实现

### 1. .NET OpenXML SDK 应用

#### 1.1 为什么选择 OpenXML SDK？

**问题背景：**
- Python 的 `python-docx` 只能处理简单表格
- 复杂表格（合并单元格、嵌套表格）会丢失格式
- 无法精确定位和填写单元格

**OpenXML SDK 优势：**
- 微软官方库，完整支持 ECMA-376 标准
- 可以读取和修改 Word 文档的底层 XML 结构
- 保留所有格式、样式、布局
- 精确控制每个单元格

#### 1.2 提取表格结构

**代码实现** (`WordFiller/Program.cs`):

```csharp
static void ExtractTableStructure(string filePath)
{
    using (WordprocessingDocument doc = WordprocessingDocument.Open(filePath, false))
    {
        var body = doc.MainDocumentPart.Document.Body;
        var tables = body.Descendants<Table>().ToList();  // 获取所有表格

        foreach (var table in tables)
        {
            var rows = table.Elements<TableRow>().ToList();  // 获取所有行
            
            foreach (var row in rows)
            {
                var cells = row.Elements<TableCell>().ToList();  // 获取所有单元格
                
                foreach (var cell in cells)
                {
                    // 提取单元格文本
                    string cellText = string.Join("", 
                        cell.Descendants<Text>().Select(t => t.Text));
                }
            }
        }
    }
}
```

**工作原理：**
1. `WordprocessingDocument.Open()` - 打开 Word 文档
2. `Descendants<Table>()` - 遍历文档中的所有表格
3. `Elements<TableRow>()` - 获取表格的每一行
4. `Elements<TableCell>()` - 获取行中的每个单元格
5. `Descendants<Text>()` - 提取单元格中的文本内容

**输出格式：**
```json
{
  "tables": [
    {
      "index": 0,
      "rows": 10,
      "cols": 4,
      "data": [
        ["姓名", "", "性别", ""],
        ["所在学校", "长春师范大学", "出生年月", "2002年03月"],
        ...
      ]
    }
  ]
}
```

#### 1.3 识别字段标签

**策略：**
表格中的字段通常有两种布局：

**布局1：左右结构**
```
| 姓名 | [空] | 性别 | [空] |
```
- 标签在左，值在右

**布局2：上下结构**
```
| 学生工作情况 |
| [空]         |
```
- 标签在上，值在下

**代码实现：**
```csharp
static bool FillFieldInTables(List<Table> tables, string label, string value)
{
    foreach (var table in tables)
    {
        var rows = table.Elements<TableRow>().ToList();
        
        for (int i = 0; i < rows.Count; i++)
        {
            var cells = rows[i].Elements<TableCell>().ToList();
            
            for (int j = 0; j < cells.Count; j++)
            {
                var cellText = GetCellText(cells[j]);
                
                // 检查是否匹配标签
                if (cellText.Contains(label))
                {
                    TableCell targetCell = null;
                    
                    // 策略1: 右侧单元格
                    if (j + 1 < cells.Count)
                    {
                        targetCell = cells[j + 1];
                    }
                    // 策略2: 下方单元格
                    else if (i + 1 < rows.Count)
                    {
                        var nextRowCells = rows[i + 1].Elements<TableCell>().ToList();
                        if (j < nextRowCells.Count)
                        {
                            targetCell = nextRowCells[j];
                        }
                    }
                    
                    if (targetCell != null)
                    {
                        SetCellText(targetCell, value);
                        return true;
                    }
                }
            }
        }
    }
    return false;
}
```

#### 1.4 填写单元格

**代码实现：**
```csharp
static void SetCellText(TableCell cell, string text)
{
    // 1. 清空单元格内容
    cell.RemoveAllChildren<Paragraph>();
    
    // 2. 创建新段落
    var paragraph = new Paragraph();
    var run = new Run();
    var textElement = new Text(text ?? "");
    
    // 3. 组装结构
    run.Append(textElement);
    paragraph.Append(run);
    cell.Append(paragraph);
}
```

**为什么这样做？**
- Word 文档的结构是：`Cell → Paragraph → Run → Text`
- 必须按照这个层级创建元素
- 直接修改 Text 可能破坏格式

### 2. AI 智能匹配流程

#### 2.1 数据准备

**Node.js 后端收集数据：**
```javascript
// 收集所有已解析文件的原始文本
const rawTexts = currentKB.files
    .filter(f => f.status === 'completed')
    .map(f => `文件: ${f.name}\n${f.rawText}`)
    .join('\n\n---\n\n');
```

#### 2.2 表格结构提取

**调用 .NET 程序：**
```javascript
async function extractTableWithDotNet(buffer) {
    // 1. 保存临时文件
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'word-extract-'));
    const inputPath = path.join(tempDir, 'input.docx');
    await fs.writeFile(inputPath, buffer);
    
    // 2. 调用 .NET 程序
    const process = spawn('dotnet', [
        'exec',
        '/path/to/WordFiller.dll',
        'extract',
        inputPath
    ]);
    
    // 3. 获取输出
    let stdout = '';
    process.stdout.on('data', (data) => {
        stdout += data.toString();
    });
    
    // 4. 解析 JSON 结果
    const result = JSON.parse(stdout);
    return result;
}
```

#### 2.3 AI 分析和匹配

**提示词设计：**
```javascript
const prompt = `你是表单填写专家。

**Word 表格结构：**
表格 1:
  行 1: "姓名" | "" | "性别" | ""
  行 2: "所在学校" | "" | "出生年月" | ""
  ...

**用户原始数据：**
文件: AI产品经理_郭含.pdf
姓名: 郭含
性别: 女
联系方式: 13390460938
工作经验:
- 2023.12-2024.03 字节跳动 产品运营
  负责抖音电商产品用户增长...
- 2025.02-至今 超星集团 AI产品经理
  负责AI教育产品需求分析...

**任务：**
1. 识别表格中的字段标签
2. 从用户数据中提取对应信息
3. 润色成完整句子，但保留所有细节

**输出：**
[
  {"label": "姓名", "value": "郭含"},
  {"label": "性别", "value": "女"},
  {"label": "学生工作情况", "value": "2023年12月至2024年3月..."}
]
`;
```

**关键点：**
- AI 看到完整的表格结构
- AI 看到完整的用户数据
- AI 理解字段之间的关系
- AI 润色但不总结

#### 2.4 执行填写

**调用 .NET 填写：**
```javascript
async function fillWordWithDotNet(buffer, fields) {
    // 1. 准备临时文件
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'word-dotnet-'));
    const inputPath = path.join(tempDir, 'input.docx');
    const outputPath = path.join(tempDir, 'output.docx');
    
    await fs.writeFile(inputPath, buffer);
    
    // 2. 准备 JSON 数据
    const jsonData = JSON.stringify(fields);
    
    // 3. 调用 .NET 程序
    const process = spawn('dotnet', [
        'exec',
        '/path/to/WordFiller.dll',
        'fill',
        inputPath,
        outputPath,
        jsonData
    ]);
    
    // 4. 读取填写后的文件
    const filledBuffer = await fs.readFile(outputPath);
    
    // 5. 清理临时文件
    await fs.rm(tempDir, { recursive: true });
    
    return filledBuffer;
}
```

### 3. 文件解析技术

#### 3.1 PDF 解析
```javascript
async function parsePDF(buffer) {
    const pdfParse = require('pdf-parse');
    const data = await pdfParse(buffer);
    return data.text;  // 直接返回原始文本
}
```

#### 3.2 图片 OCR
```javascript
async function parseImage(buffer) {
    try {
        // 1. 尝试百度 OCR
        const ocrResponse = await axios.post(
            'https://aip.baidubce.com/rest/2.0/ocr/v1/accurate_basic',
            { image: buffer.toString('base64') }
        );
        return ocrResponse.data.words_result.map(w => w.words).join('\n');
    } catch (error) {
        // 2. 失败则使用 GPT Vision
        const response = await axios.post(
            'https://api.openai.com/v1/chat/completions',
            {
                model: 'gpt-4o',
                messages: [{
                    role: 'user',
                    content: [
                        { type: 'text', text: '识别图片中的所有文字' },
                        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${buffer.toString('base64')}` }}
                    ]
                }]
            }
        );
        return response.data.choices[0].message.content;
    }
}
```

---

## 🚀 部署教程

### 环境要求
- 服务器: Linux (Ubuntu 20.04+ 推荐)
- Node.js: 18.x+
- .NET: 6.0+
- 域名: hannnienn.com

### 步骤 1: 连接服务器

```bash
# SSH 连接到酷兔云服务器
ssh root@your-server-ip
```

### 步骤 2: 安装依赖

```bash
# 更新系统
apt update && apt upgrade -y

# 安装 Node.js 18
curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
apt install -y nodejs

# 验证安装
node -v  # 应该显示 v18.x.x
npm -v

# 安装 .NET 6.0
wget https://packages.microsoft.com/config/ubuntu/20.04/packages-microsoft-prod.deb -O packages-microsoft-prod.deb
dpkg -i packages-microsoft-prod.deb
rm packages-microsoft-prod.deb

apt update
apt install -y dotnet-sdk-6.0

# 验证安装
dotnet --version  # 应该显示 6.0.x

# 安装 PM2 (进程管理)
npm install -g pm2
```

### 步骤 3: 上传代码

```bash
# 在本地打包代码
cd /Users/guohan/ima_copy
tar -czf kb_table.tar.gz kb_table/

# 上传到服务器
scp kb_table.tar.gz root@your-server-ip:/root/

# 在服务器上解压
ssh root@your-server-ip
cd /root
tar -xzf kb_table.tar.gz
cd kb_table
```

### 步骤 4: 配置环境变量

```bash
# 创建 .env 文件
cd /root/kb_table
nano .env
```

**输入以下内容：**
```env
# OpenAI API
OPENAI_API_KEY=your-openai-api-key
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o

# 百度 OCR
BAIDU_OCR_API_KEY=your-baidu-api-key
BAIDU_OCR_SECRET_KEY=your-baidu-secret-key

# TextIn (可选)
TEXTIN_APP_ID=your-textin-app-id
TEXTIN_SECRET_CODE=your-textin-secret-code

# Word 填写方法
WORD_FILL_METHOD=dotnet
```

**保存并退出：** `Ctrl+X` → `Y` → `Enter`

### 步骤 5: 编译 .NET 程序

```bash
# 进入 WordFiller 目录
cd /root/kb_table/../WordFiller

# 编译
dotnet build -c Release

# 验证编译结果
ls bin/Release/net6.0/WordFiller.dll
```

### 步骤 6: 安装 Node.js 依赖

```bash
cd /root/kb_table
npm install
```

### 步骤 7: 配置 Nginx 反向代理

```bash
# 安装 Nginx
apt install -y nginx

# 创建配置文件
nano /etc/nginx/sites-available/kb_table
```

**输入以下内容：**
```nginx
server {
    listen 80;
    server_name hannnienn.com www.hannnienn.com;

    # 静态文件
    location / {
        root /root/kb_table;
        index kb_table.html;
        try_files $uri $uri/ =404;
    }

    # API 代理
    location /api/ {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        
        # 增加超时时间（AI 处理可能较慢）
        proxy_connect_timeout 300s;
        proxy_send_timeout 300s;
        proxy_read_timeout 300s;
    }

    # 上传文件访问
    location /uploads/ {
        alias /root/kb_table/uploads/;
        autoindex off;
    }

    # 文件上传大小限制
    client_max_body_size 100M;
}
```

**保存并退出**

```bash
# 启用配置
ln -s /etc/nginx/sites-available/kb_table /etc/nginx/sites-enabled/

# 删除默认配置
rm /etc/nginx/sites-enabled/default

# 测试配置
nginx -t

# 重启 Nginx
systemctl restart nginx
systemctl enable nginx
```

### 步骤 8: 启动应用

```bash
cd /root/kb_table

# 使用 PM2 启动
pm2 start server.js --name kb_table

# 设置开机自启
pm2 startup
pm2 save

# 查看日志
pm2 logs kb_table
```

### 步骤 9: 配置域名解析

1. 登录酷兔云控制台
2. 找到你的服务器公网 IP
3. 登录域名管理后台（hannnienn.com）
4. 添加 A 记录：
   - 主机记录: `@`
   - 记录类型: `A`
   - 记录值: `你的服务器IP`
   - TTL: `600`
5. 添加 www 记录：
   - 主机记录: `www`
   - 记录类型: `A`
   - 记录值: `你的服务器IP`
   - TTL: `600`

### 步骤 10: 测试访问

```bash
# 等待 DNS 生效（5-10分钟）
# 然后访问
http://hannnienn.com
```

### 步骤 11: 常用管理命令

```bash
# 查看应用状态
pm2 status

# 查看日志
pm2 logs kb_table

# 重启应用
pm2 restart kb_table

# 停止应用
pm2 stop kb_table

# 查看 Nginx 日志
tail -f /var/log/nginx/access.log
tail -f /var/log/nginx/error.log

# 重启 Nginx
systemctl restart nginx
```

### 步骤 12: 更新代码

```bash
# 在本地修改代码后
cd /Users/guohan/ima_copy
tar -czf kb_table.tar.gz kb_table/
scp kb_table.tar.gz root@your-server-ip:/root/

# 在服务器上
cd /root
tar -xzf kb_table.tar.gz
cd kb_table
npm install  # 如果有新依赖
pm2 restart kb_table
```

---

## 🔍 故障排查

### 问题 1: 端口被占用
```bash
# 查找占用端口的进程
lsof -i:3001

# 杀死进程
kill -9 <PID>
```

### 问题 2: .NET 程序找不到
```bash
# 检查 .NET 安装
dotnet --version

# 检查 DLL 路径
ls /root/kb_table/../WordFiller/bin/Release/net6.0/WordFiller.dll

# 修改 server.js 中的路径
nano /root/kb_table/server.js
# 搜索 WordFiller.dll 并修改为正确路径
```

### 问题 3: 文件上传失败
```bash
# 检查 uploads 目录权限
chmod 755 /root/kb_table/uploads

# 检查 Nginx 配置
nginx -t
```

### 问题 4: AI 调用失败
```bash
# 检查环境变量
cat /root/kb_table/.env

# 测试 API 连接
curl -H "Authorization: Bearer your-api-key" \
  https://api.openai.com/v1/models
```

---

## 📊 性能优化建议

1. **启用 Gzip 压缩** (Nginx)
2. **配置文件缓存**
3. **使用 CDN 加速静态资源**
4. **定期清理临时文件**
5. **监控服务器资源使用**

---

## 🎉 完成！

现在你的知识库智能填表系统已经部署完成，可以通过 `http://hannnienn.com` 访问了！
