const express = require('express');
const cors = require('cors');
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const path = require('path');
const fs = require('fs').promises;
const { fillWordWithDotNet, extractTableWithDotNet } = require(path.join(__dirname, 'word_dotnet_filler'));
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const app = express();
const PORT = 3001;

// 创建必要的目录
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const DATA_FILE = path.join(__dirname, 'data.json');

// 配置
app.use(cors());
app.use(express.json());
app.use(express.static('.'));
app.use('/uploads', express.static(UPLOADS_DIR)); // 提供上传文件的访问

async function ensureDirectories() {
    try {
        await fs.mkdir(UPLOADS_DIR, { recursive: true });
        
        // 初始化数据文件
        try {
            await fs.access(DATA_FILE);
        } catch {
            await fs.writeFile(DATA_FILE, JSON.stringify({ knowledgeBases: [] }, null, 2));
        }
    } catch (error) {
        console.error('创建目录失败:', error);
    }
}

ensureDirectories();

function normalizeFileRecord(file) {
    if (!file) {
        return file;
    }

    return {
        ...file,
        name: decodeFileName(file.name)
    };
}

function normalizeData(data) {
    const knowledgeBases = Array.isArray(data?.knowledgeBases) ? data.knowledgeBases : [];

    return {
        knowledgeBases: knowledgeBases.map(kb => ({
            ...kb,
            name: kb.name,
            files: Array.isArray(kb.files) ? kb.files.map(normalizeFileRecord) : []
        }))
    };
}

// 读取数据
async function loadData() {
    try {
        const data = await fs.readFile(DATA_FILE, 'utf-8');
        return normalizeData(JSON.parse(data));
    } catch {
        return { knowledgeBases: [] };
    }
}

// 保存数据
async function saveData(data) {
    await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2));
}

function decodeFileName(fileName) {
    if (!fileName) {
        return '';
    }

    try {
        const decoded = Buffer.from(fileName, 'latin1').toString('utf8');
        return decoded.includes('�') ? fileName : decoded;
    } catch {
        return fileName;
    }
}

function normalizeFieldLabel(text) {
    return String(text || '')
        .replace(/<br\s*\/?>/gi, '')
        .replace(/\s+/g, '')
        .trim();
}

function normalizeFileRecord(file) {
    if (!file) {
        return file;
    }

    return {
        ...file,
        name: decodeFileName(file.name)
    };
}

function normalizeData(data) {
    const knowledgeBases = Array.isArray(data?.knowledgeBases) ? data.knowledgeBases : [];

    return {
        knowledgeBases: knowledgeBases.map(kb => ({
            ...kb,
            name: kb.name,
            files: Array.isArray(kb.files) ? kb.files.map(normalizeFileRecord) : []
        }))
    };
}

// 配置 multer 存储
const storage = multer.diskStorage({
    destination: async (req, file, cb) => {
        cb(null, UPLOADS_DIR);
    },
    filename: (req, file, cb) => {
        file.originalname = decodeFileName(file.originalname);
        const uniqueName = Date.now() + '-' + Math.random().toString(36).substring(7) + path.extname(file.originalname);
        cb(null, uniqueName);
    }
});

const upload = multer({ storage });

// 首页
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'kb_table.html'));
});

// ========== 知识库管理 API ==========

// 获取所有知识库
app.get('/api/knowledge-bases', async (req, res) => {
    try {
        const data = await loadData();
        res.json(data.knowledgeBases);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 创建知识库
app.post('/api/knowledge-bases', async (req, res) => {
    try {
        const { name } = req.body;
        if (!name) {
            return res.status(400).json({ error: '缺少知识库名称' });
        }

        const data = await loadData();
        const kb = {
            id: Date.now().toString(),
            name,
            files: [],
            createdAt: new Date().toISOString()
        };

        data.knowledgeBases.push(kb);
        await saveData(data);

        res.json(kb);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 删除知识库
app.delete('/api/knowledge-bases/:id', async (req, res) => {
    try {
        const data = await loadData();
        const kb = data.knowledgeBases.find(k => k.id === req.params.id);
        
        if (!kb) {
            return res.status(404).json({ error: '知识库不存在' });
        }

        // 删除所有文件
        for (const file of kb.files) {
            try {
                await fs.unlink(path.join(UPLOADS_DIR, file.storedName));
            } catch (err) {
                console.error('删除文件失败:', err);
            }
        }

        // 删除知识库
        data.knowledgeBases = data.knowledgeBases.filter(k => k.id !== req.params.id);
        await saveData(data);

        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 获取知识库详情
app.get('/api/knowledge-bases/:id', async (req, res) => {
    try {
        const data = await loadData();
        const kb = data.knowledgeBases.find(k => k.id === req.params.id);
        
        if (!kb) {
            return res.status(404).json({ error: '知识库不存在' });
        }

        res.json(kb);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ========== 文件管理 API ==========

// ========== 文件管理 API ==========

// 上传并解析文件
app.post('/api/knowledge-bases/:kbId/files', upload.single('file'), async (req, res) => {
    try {
        const kbId = req.params.kbId;
        const file = req.file;
        
        if (!file) {
            return res.status(400).json({ error: '没有文件' });
        }

        console.log('上传文件:', file.originalname, '到知识库:', kbId);

        // 读取文件内容
        const fileBuffer = await fs.readFile(file.path);

        // 解析文件
        let rawText = '';
        let status = 'completed';
        let errorMessage = null;

        try {
            if (file.mimetype.includes('pdf')) {
                rawText = await parsePDF(fileBuffer);
            } else if (file.mimetype.includes('image')) {
                rawText = await parseImage(fileBuffer);
            } else if (file.mimetype.includes('word')) {
                rawText = await parseWord(fileBuffer);
            } else {
                rawText = fileBuffer.toString('utf-8');
            }
        } catch (error) {
            console.error('解析失败:', error.message);
            status = 'failed';
            errorMessage = error.message;
        }

        // 保存到数据库
        const data = await loadData();
        const kb = data.knowledgeBases.find(k => k.id === kbId);
        
        if (!kb) {
            await fs.unlink(file.path); // 删除上传的文件
            return res.status(404).json({ error: '知识库不存在' });
        }

        const fileItem = {
            id: Date.now().toString() + Math.random(),
            name: file.originalname,
            storedName: file.filename,
            size: file.size,
            type: file.mimetype,
            uploadedAt: new Date().toISOString(),
            status,
            rawText,
            errorMessage
        };

        kb.files.push(fileItem);
        await saveData(data);

        console.log('文件保存成功，状态:', status);

        res.json(fileItem);

    } catch (error) {
        console.error('文件上传失败:', error);
        if (req.file) {
            try {
                await fs.unlink(req.file.path);
            } catch {}
        }
        res.status(500).json({ error: error.message });
    }
});

// 重新解析文件
app.post('/api/knowledge-bases/:kbId/files/:fileId/reparse', async (req, res) => {
    try {
        const { kbId, fileId } = req.params;
        
        const data = await loadData();
        const kb = data.knowledgeBases.find(k => k.id === kbId);
        
        if (!kb) {
            return res.status(404).json({ error: '知识库不存在' });
        }

        const file = kb.files.find(f => f.id === fileId);
        if (!file) {
            return res.status(404).json({ error: '文件不存在' });
        }

        console.log('重新解析文件:', file.name);

        // 读取文件
        const filePath = path.join(UPLOADS_DIR, file.storedName);
        const fileBuffer = await fs.readFile(filePath);

        // 重新解析
        let rawText = '';
        let status = 'completed';
        let errorMessage = null;

        try {
            if (file.type.includes('pdf')) {
                rawText = await parsePDF(fileBuffer);
            } else if (file.type.includes('image')) {
                rawText = await parseImage(fileBuffer);
            } else if (file.type.includes('word')) {
                rawText = await parseWord(fileBuffer);
            } else {
                rawText = fileBuffer.toString('utf-8');
            }
        } catch (error) {
            console.error('重新解析失败:', error.message);
            status = 'failed';
            errorMessage = error.message;
        }

        // 更新数据
        file.status = status;
        file.rawText = rawText;
        file.errorMessage = errorMessage;
        await saveData(data);

        console.log('重新解析完成，状态:', status);

        res.json(file);

    } catch (error) {
        console.error('重新解析失败:', error);
        res.status(500).json({ error: error.message });
    }
});

// 删除文件
app.delete('/api/knowledge-bases/:kbId/files/:fileId', async (req, res) => {
    try {
        const { kbId, fileId } = req.params;
        
        const data = await loadData();
        const kb = data.knowledgeBases.find(k => k.id === kbId);
        
        if (!kb) {
            return res.status(404).json({ error: '知识库不存在' });
        }

        const fileIndex = kb.files.findIndex(f => f.id === fileId);
        if (fileIndex === -1) {
            return res.status(404).json({ error: '文件不存在' });
        }

        const file = kb.files[fileIndex];

        // 删除物理文件
        try {
            await fs.unlink(path.join(UPLOADS_DIR, file.storedName));
        } catch (err) {
            console.error('删除物理文件失败:', err);
        }

        // 从数据库删除
        kb.files.splice(fileIndex, 1);
        await saveData(data);

        res.json({ success: true });

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 文件解析 API（保留兼容性）
app.post('/api/parse-file', upload.single('file'), async (req, res) => {
    try {
        const file = req.file;
        if (!file) {
            return res.status(400).json({ error: '没有文件' });
        }

        console.log('解析文件:', file.originalname);

        // 读取文件
        const fileBuffer = await fs.readFile(file.path);
        let rawText = '';

        // 根据文件类型解析
        if (file.mimetype.includes('pdf')) {
            rawText = await parsePDF(fileBuffer);
        } else if (file.mimetype.includes('image')) {
            rawText = await parseImage(fileBuffer);
        } else if (file.mimetype.includes('word')) {
            rawText = await parseWord(fileBuffer);
        } else {
            rawText = fileBuffer.toString('utf-8');
        }

        console.log('解析完成，文本长度:', rawText.length);

        // 删除临时文件
        await fs.unlink(file.path);

        res.json({
            success: true,
            rawText: rawText,
            fileName: file.originalname
        });

    } catch (error) {
        console.error('文件解析失败:', error);
        if (req.file) {
            try {
                await fs.unlink(req.file.path);
            } catch {}
        }
        res.status(500).json({ error: error.message });
    }
});

// 简化的填表 API - 使用 .NET 提取表格 + AI 智能匹配
app.post('/api/fill-form-simple', upload.single('file'), async (req, res) => {
    try {
        const file = req.file;
        const rawTexts = req.body.rawTexts;

        if (!file || !rawTexts) {
            return res.status(400).json({ error: '缺少文件或原始文本' });
        }

        console.log('\n========== 开始智能填表 ==========');
        console.log('表单文件:', file.originalname);
        console.log('原始文本长度:', rawTexts.length);
        console.log('\n========== 用户原始数据（前2000字符）==========');
        console.log(rawTexts.substring(0, 2000));
        console.log('==========\n');

        // 读取文件
        const fileBuffer = await fs.readFile(file.path);

        // 1. 使用 .NET 提取表格结构
        console.log('使用 .NET 提取表格结构...');
        const tableStructure = await extractTableWithDotNet(fileBuffer);
        console.log('提取到', tableStructure.tables.length, '个表格');

        // 2. 使用 AI 分析表格并生成填写方案
        console.log('AI 分析表格并匹配用户数据...');
        const fields = await analyzeTableAndMatch(tableStructure, rawTexts);
        console.log('AI 生成了', fields.length, '个填写方案');
        console.log('填写数据:', JSON.stringify(fields, null, 2));

        // 3. 使用 .NET 填写
        const filledBuffer = await fillWordWithDotNet(fileBuffer, fields);
        console.log('✅ 填写完成');

        // 保存填写后的文件
        const outputFileName = 'filled_' + Date.now() + '_' + file.originalname;
        const outputPath = path.join(UPLOADS_DIR, outputFileName);
        await fs.writeFile(outputPath, filledBuffer);

        // 删除临时上传的文件
        await fs.unlink(file.path);

        res.json({
            success: true,
            filledCount: fields.filter(f => f.value && f.value.trim()).length,
            totalFields: fields.length,
            downloadUrl: `/uploads/${outputFileName}`
        });

    } catch (error) {
        console.error('填表失败:', error);
        if (req.file) {
            try {
                await fs.unlink(req.file.path);
            } catch {}
        }
        res.status(500).json({ error: error.message });
    }
});

// 下载 API
app.get('/api/download/:id', (req, res) => {
    const fileData = global.downloadFiles?.[req.params.id];
    if (!fileData) {
        return res.status(404).json({ error: '文件不存在' });
    }

    res.setHeader('Content-Type', fileData.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileData.fileName)}`);
    res.send(fileData.buffer);
});

// 解析 PDF
async function parsePDF(buffer) {
    const pdfParse = require('pdf-parse');
    const data = await pdfParse(buffer);
    return data.text;
}

// 解析图片（OCR）
// 解析图片（OCR）
async function parseImage(buffer) {
    try {
        // 先尝试百度 OCR
        const tokenResponse = await axios.post(
            'https://aip.baidubce.com/oauth/2.0/token',
            null,
            {
                params: {
                    grant_type: 'client_credentials',
                    client_id: process.env.BAIDU_OCR_API_KEY,
                    client_secret: process.env.BAIDU_OCR_SECRET_KEY
                }
            }
        );

        const accessToken = tokenResponse.data.access_token;

        // 调用 OCR
        const formData = new FormData();
        formData.append('image', buffer.toString('base64'));

        const ocrResponse = await axios.post(
            `https://aip.baidubce.com/rest/2.0/ocr/v1/accurate_basic?access_token=${accessToken}`,
            formData,
            { headers: formData.getHeaders() }
        );

        const words = ocrResponse.data.words_result || [];
        const text = words.map(w => w.words).join('\n');
        
        if (text.trim()) {
            console.log('✓ 百度 OCR 成功');
            return text;
        }
        
        throw new Error('百度 OCR 返回空结果');

    } catch (error) {
        console.log('百度 OCR 失败，尝试 GPT Vision:', error.message);
        
        // 使用 GPT Vision 作为备用
        try {
            const base64Image = buffer.toString('base64');
            const response = await axios.post(
                'https://api.openai.com/v1/chat/completions',
                {
                    model: 'gpt-4o',
                    messages: [
                        {
                            role: 'user',
                            content: [
                                {
                                    type: 'text',
                                    text: '请识别图片中的所有文字，按原始布局输出，不要添加任何解释。'
                                },
                                {
                                    type: 'image_url',
                                    image_url: {
                                        url: `data:image/jpeg;base64,${base64Image}`
                                    }
                                }
                            ]
                        }
                    ],
                    max_completion_tokens: 4000
                },
                {
                    headers: {
                        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
                        'Content-Type': 'application/json'
                    }
                }
            );

            const text = response.data.choices[0].message.content;
            console.log('✓ GPT Vision 成功');
            return text;

        } catch (visionError) {
            console.error('GPT Vision 也失败了:', visionError.message);
            throw new Error('图片识别失败：百度 OCR 和 GPT Vision 都无法识别');
        }
    }
}

// 解析 Word
async function parseWord(buffer) {
    const mammoth = require('mammoth');
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
}

// 使用 TextIn 解析表格
async function parseTableWithTextIn(buffer) {
    try {
        const response = await axios.post(
            'https://api.textin.com/ai/service/v1/pdf_to_markdown',
            buffer,
            {
                headers: {
                    'x-ti-app-id': process.env.TEXTIN_APP_ID,
                    'x-ti-secret-code': process.env.TEXTIN_SECRET_CODE,
                    'Content-Type': 'application/octet-stream'
                },
                params: {
                    parse_mode: 'auto',
                    table_flavor: 'html'
                }
            }
        );

        const detail = response.data.result?.detail || [];
        const fields = [];
        const seen = new Set();

        detail.forEach(item => {
            if (item.type === 'table' && item.cells) {
                item.cells.forEach(cell => {
                    const rawText = (cell.text || '').trim();
                    const normalizedText = normalizeFieldLabel(rawText);
                    if (normalizedText && isLabelCell(normalizedText) && !seen.has(normalizedText)) {
                        seen.add(normalizedText);
                        fields.push({ label: normalizedText });
                    }
                });
            }
        });

        return { fields };

    } catch (error) {
        console.error('TextIn 解析失败:', error.message);
        return { fields: [] };
    }
}

// 判断是否是标签单元格
function isLabelCell(text) {
    const normalizedText = normalizeFieldLabel(text);
    if (!normalizedText || normalizedText.length > 30) return false;
    
    const labelPatterns = [
        /姓名|性别|年龄|出生年月|出生|联系|电话|邮箱|地址|学校|专业|院系|学号|政治面貌|籍贯|E-mail/i,
        /工作情况|学生工作情况|获奖情况|工作|获奖|经历|荣誉|奖项|简历|教育|实习|技能|特长/,
        /担任职务|担任|职务|排名|百分比|综合成绩|综合|成绩|分数|学分|绩点/,
        /院系意见|学校/,
        /[：:]$/
    ];

    return labelPatterns.some(pattern => pattern.test(normalizedText));
}



// AI 分析表格并匹配用户数据
async function analyzeTableAndMatch(tableStructure, rawTexts) {
    try {
        // 将表格结构转换为易读格式
        let tableDescription = '';
        tableStructure.tables.forEach((table, tableIndex) => {
            tableDescription += `\n表格 ${tableIndex + 1}:\n`;
            table.data.forEach((row, rowIndex) => {
                tableDescription += `  行 ${rowIndex + 1}: ${row.map(cell => `"${cell}"`).join(' | ')}\n`;
            });
        });

        const prompt = `你是表单填写专家。请严格按照以下步骤处理：

**步骤1：解析表格结构**
仔细分析以下表格结构，识别所有字段标签：

**表格结构：**
${tableDescription}

**步骤2：逐一匹配字段**
请按照表格中的字段顺序，一个字段一个字段地在用户数据中查找对应信息：

**用户原始数据：**
${rawTexts.substring(0, 10000)}

**匹配规则：**
1. **严格逐一处理**：对表格中的每个字段标签，都要在用户数据中查找对应信息
2. **确保不遗漏**：必须处理表格中的所有字段，不能漏掉任何一个
3. **置信度控制**：只有在用户数据中明确找到的信息才填写，置信度低或不确定的信息保持为空字符串
4. **准确匹配**：确保字段类型与数据类型匹配，特别注意：
   - 「院系」字段应填写学院名称（如计算机学院）
   - 「专业」字段应填写专业名称（如人工智能）
   - 不要混淆院系和专业信息
5. **自然语言处理**：对于「获奖情况」等字段，要将列表形式的信息转换为完整、通顺、有逻辑的句子
6. **完整保留**：找到的信息要完整保留，不要总结或省略

**步骤3：生成填写方案**
为每个字段生成填写方案，确保：
- label 必须是表格中实际存在的字段标签文本
- value 是从用户数据中找到的准确信息，或空字符串
- 对于「获奖情况」等字段，要进行自然语言处理：
  - 将列表形式的奖项转换为完整的句子
  - 使用适当的连接词，使表达更流畅
  - 保持专业、规范的语言风格
  - 完整保留所有奖项信息
- 所有字段都有对应的值（即使为空）

**输出格式：**
请生成标准 JSON 数组，包含表格中的所有字段：
\`\`\`json
[
  {"label": "字段1", "value": "找到的信息1"},
  {"label": "字段2", "value": "找到的信息2"},
  {"label": "字段3", "value": ""},
  {"label": "字段4", "value": ""}
]
\`\`\`

**最终要求：**
- 严格按照「解析表结构 → 逐一找数据 → 填表」的流程
- 确保所有字段都被处理，不遗漏任何一个
- 只填写用户数据中明确存在的信息，不确定的保持为空
- 只返回 JSON 数组，不要其他解释

只返回 JSON 数组，不要其他解释。`;

        const response = await axios.post(
            `${process.env.OPENAI_BASE_URL}/chat/completions`,
            {
                model: process.env.OPENAI_MODEL || 'gpt-4o',
                messages: [{ role: 'user', content: prompt }],
                temperature: 0.2,
                max_completion_tokens: 4000
            },
            {
                headers: {
                    'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
                    'Content-Type': 'application/json'
                }
            }
        );

        let content = response.data.choices[0].message.content.trim();
        
        // 提取 JSON
        const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/) || 
                         content.match(/```\s*([\s\S]*?)\s*```/) ||
                         content.match(/\[[\s\S]*\]/);
        
        if (jsonMatch) {
            content = jsonMatch[1] || jsonMatch[0];
        }

        return JSON.parse(content);

    } catch (error) {
        console.error('AI 分析失败:', error.message);
        throw error;
    }
}

// 使用 AI 提取字段值（旧方法，保留兼容性）
async function extractFieldsWithAI(fields, rawTexts) {
    try {
        const prompt = `你是表单填写专家。根据原始文档内容，为表单字段填写合适的值。

**表单字段：**
${fields.map(f => f.label).join(', ')}

**原始文档内容：**
${rawTexts.substring(0, 8000)}

**填写规则：**
1. 从原始文档中提取信息，适当润色使其更规范
2. 保持信息的完整性和准确性
3. 对于工作经历、获奖情况等，保留详细信息
4. 如果文档中没有某个字段的信息，返回空字符串

**输出格式（JSON）：**
\`\`\`json
[
  {"label": "姓名", "value": "张三"},
  {"label": "工作经历", "value": "2023.12-2024.03 字节跳动 产品运营\\n负责..."}
]
\`\`\`

只返回 JSON，不要解释。`;

        const response = await axios.post(
            `${process.env.OPENAI_BASE_URL}/chat/completions`,
            {
                model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
                messages: [{ role: 'user', content: prompt }],
                temperature: 0.3,
                max_tokens: 4000
            },
            {
                headers: {
                    'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
                    'Content-Type': 'application/json'
                }
            }
        );

        let content = response.data.choices[0].message.content.trim();
        
        // 提取 JSON
        const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/) || 
                         content.match(/```\s*([\s\S]*?)\s*```/) ||
                         content.match(/\[[\s\S]*\]/);
        
        if (jsonMatch) {
            content = jsonMatch[1] || jsonMatch[0];
        }

        return JSON.parse(content);

    } catch (error) {
        console.error('AI 提取失败:', error.message);
        return fields.map(f => ({ label: f.label, value: '' }));
    }
}

app.listen(PORT, () => {
    console.log(`✅ 服务器运行在 http://localhost:${PORT}`);
});
