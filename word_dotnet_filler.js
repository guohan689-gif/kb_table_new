/**
 * Word 填写器 - 使用 .NET OpenXML SDK
 * 调用 WordFiller.dll 来填写 Word 文档
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

/**
 * 使用 .NET OpenXML SDK 填写 Word 文档
 * @param {Buffer} wordBuffer - Word 文档 Buffer
 * @param {Array} fields - 字段数组 [{label, value}]
 * @returns {Promise<Buffer>} - 填写后的 Word 文档 Buffer
 */
async function fillWordWithDotNet(wordBuffer, fields) {
    console.log(`开始使用 .NET OpenXML SDK 填写 Word，共 ${fields.length} 个字段`);

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'word-dotnet-'));
    const inputPath = path.join(tempDir, 'input.docx');
    const outputPath = path.join(tempDir, 'output.docx');

    try {
        fs.writeFileSync(inputPath, wordBuffer);

        // 准备 JSON 数据
        const jsonData = JSON.stringify(fields);

        console.log('调用 .NET 程序...');

        const dotnetPath = '/usr/local/share/dotnet/dotnet';
        const dllPath = path.join(__dirname, 'WordFiller', 'bin', 'Release', 'net10.0', 'WordFiller.dll');

        const result = await executeDotNetFill(dotnetPath, dllPath, inputPath, outputPath, jsonData);

        console.log('.NET 程序输出:', result.stdout);

        if (result.stderr) {
            console.error('.NET 程序 stderr:', result.stderr);
        }

        if (!fs.existsSync(outputPath)) {
            throw new Error('输出文件不存在');
        }

        const outputBuffer = fs.readFileSync(outputPath);

        console.log('✅ .NET 填写完成');

        return outputBuffer;

    } catch (error) {
        console.error('填写失败:', error.message);
        throw error;
    } finally {
        cleanupTempFiles(tempDir, [inputPath, outputPath]);
    }
}

/**
 * 提取 Word 文档中的表格结构
 * @param {Buffer} wordBuffer - Word 文档 Buffer
 * @returns {Promise<Object>} - 表格结构
 */
async function extractTableWithDotNet(wordBuffer) {
    console.log('开始提取表格结构...');

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'word-extract-'));
    const inputPath = path.join(tempDir, 'input.docx');

    try {
        fs.writeFileSync(inputPath, wordBuffer);

        const dotnetPath = '/usr/local/share/dotnet/dotnet';
        const dllPath = path.join(__dirname, 'WordFiller', 'bin', 'Release', 'net10.0', 'WordFiller.dll');

        const result = await executeDotNetExtract(dotnetPath, dllPath, inputPath);

        console.log('.NET 程序输出:', result.stdout);

        if (result.stderr) {
            console.error('.NET 程序 stderr:', result.stderr);
        }

        const tableStructure = JSON.parse(result.stdout);

        console.log('✅ 表格结构提取完成');

        return tableStructure;

    } catch (error) {
        console.error('提取失败:', error.message);
        throw error;
    } finally {
        cleanupTempFiles(tempDir, [inputPath]);
    }
}

/**
 * 执行 .NET fill 命令
 */
function executeDotNetFill(dotnetPath, dllPath, inputPath, outputPath, jsonData) {
    return new Promise((resolve, reject) => {
        const args = [
            dllPath,
            'fill',
            inputPath,
            outputPath,
            jsonData
        ];

        console.log('执行命令:', dotnetPath, args.join(' '));

        const process = spawn(dotnetPath, args);

        let stdout = '';
        let stderr = '';

        process.stdout.on('data', (data) => {
            stdout += data.toString();
        });

        process.stderr.on('data', (data) => {
            stderr += data.toString();
        });

        process.on('close', (code) => {
            if (code === 0) {
                resolve({ stdout, stderr });
            } else {
                reject(new Error(`dotnet 进程退出码: ${code}\nstderr: ${stderr}\nstdout: ${stdout}`));
            }
        });

        process.on('error', (error) => {
            reject(error);
        });
    });
}

/**
 * 执行 .NET extract 命令
 */
function executeDotNetExtract(dotnetPath, dllPath, inputPath) {
    return new Promise((resolve, reject) => {
        const args = [
            dllPath,
            'extract',
            inputPath
        ];

        console.log('执行命令:', dotnetPath, args.join(' '));

        const process = spawn(dotnetPath, args);

        let stdout = '';
        let stderr = '';

        process.stdout.on('data', (data) => {
            stdout += data.toString();
        });

        process.stderr.on('data', (data) => {
            stderr += data.toString();
        });

        process.on('close', (code) => {
            if (code === 0) {
                resolve({ stdout, stderr });
            } else {
                reject(new Error(`dotnet 进程退出码: ${code}\nstderr: ${stderr}\nstdout: ${stdout}`));
            }
        });

        process.on('error', (error) => {
            reject(error);
        });
    });
}

/**
 * 清理临时文件
 */
function cleanupTempFiles(tempDir, files) {
    try {
        files.forEach(file => {
            if (fs.existsSync(file)) {
                fs.unlinkSync(file);
            }
        });
        if (fs.existsSync(tempDir)) {
            fs.rmdirSync(tempDir);
        }
    } catch (cleanupError) {
        console.error('清理临时文件失败:', cleanupError);
    }
}

module.exports = {
    fillWordWithDotNet,
    extractTableWithDotNet
};