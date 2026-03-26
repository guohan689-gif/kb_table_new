// 全局状态
let knowledgeBases = [];
let currentKB = null;

const API_BASE = 'http://localhost:3001';

// 初始化
window.addEventListener('DOMContentLoaded', () => {
    loadKnowledgeBases();
    setupDragDrop();
    setupModalClose();
});

// 加载知识库列表
async function loadKnowledgeBases() {
    try {
        const response = await fetch(`${API_BASE}/api/knowledge-bases`);
        if (!response.ok) {
            throw new Error('加载知识库失败');
        }

        knowledgeBases = await response.json();
        renderKBGrid();
    } catch (error) {
        console.error('加载知识库失败:', error);
        alert('加载知识库失败: ' + error.message);
    }
}

// 显示新建知识库弹窗
function showCreateKbModal() {
    const modal = document.getElementById('createKbModal');
    const input = document.getElementById('kbNameInput');
    modal.classList.add('show');
    input.value = '';
    input.focus();
}

// 关闭新建知识库弹窗
function closeCreateKbModal() {
    document.getElementById('createKbModal').classList.remove('show');
}

// 创建知识库
async function createKnowledgeBase() {
    const name = document.getElementById('kbNameInput').value.trim();
    if (!name) {
        alert('请输入知识库名称');
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/api/knowledge-bases`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ name })
        });

        if (!response.ok) {
            const error = await safeParseJson(response);
            throw new Error(error?.error || '创建失败');
        }

        await loadKnowledgeBases();
        closeCreateKbModal();
    } catch (error) {
        console.error('创建知识库失败:', error);
        alert('创建知识库失败: ' + error.message);
    }
}

// 渲染知识库网格
function renderKBGrid() {
    const container = document.getElementById('kbGrid');

    if (!knowledgeBases.length) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-folder-open"></i>
                <p>暂无知识库，请先创建</p>
            </div>
        `;
        return;
    }

    container.innerHTML = knowledgeBases.map(kb => `
        <div class="kb-card" onclick="openKB('${escapeSingleQuote(kb.id)}')">
            <div class="kb-card-header">
                <div class="kb-card-icon">
                    <i class="fas fa-folder"></i>
                </div>
                <div class="kb-card-title">${escapeHtml(kb.name)}</div>
            </div>
            <div class="kb-card-meta">
                <span><i class="fas fa-file"></i> ${(kb.files || []).length} 个文件</span>
                <span>${formatDate(kb.createdAt)}</span>
            </div>
            <div class="file-card-actions">
                <button class="btn-delete" onclick="event.stopPropagation(); deleteKnowledgeBase('${escapeSingleQuote(kb.id)}')" title="删除知识库">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}

async function deleteKnowledgeBase(id) {
    if (!confirm('确定要删除这个知识库吗？知识库中的文件也会一并删除。')) {
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/api/knowledge-bases/${encodeURIComponent(id)}`, {
            method: 'DELETE'
        });

        if (!response.ok) {
            const error = await safeParseJson(response);
            throw new Error(error?.error || '删除知识库失败');
        }

        knowledgeBases = knowledgeBases.filter(kb => kb.id !== id);
        renderKBGrid();
    } catch (error) {
        console.error('删除知识库失败:', error);
        alert('删除知识库失败: ' + error.message);
    }
}

// 打开知识库详情
async function openKB(id) {
    try {
        const response = await fetch(`${API_BASE}/api/knowledge-bases/${encodeURIComponent(id)}`);
        if (!response.ok) {
            const error = await safeParseJson(response);
            throw new Error(error?.error || '打开失败');
        }

        currentKB = await response.json();

        document.getElementById('kbListView').classList.remove('active');
        document.getElementById('kbListView').style.display = 'none';
        document.getElementById('kbDetailView').style.display = 'block';

        document.getElementById('currentKbName').innerHTML = `
            <i class="fas fa-folder-open"></i>
            ${escapeHtml(currentKB.name)}
        `;

        renderFileGrid();
        updateFillFormButton();
    } catch (error) {
        console.error('打开知识库失败:', error);
        alert('打开知识库失败: ' + error.message);
    }
}

// 返回知识库列表
function backToKbList() {
    currentKB = null;
    document.getElementById('kbDetailView').style.display = 'none';
    document.getElementById('kbListView').style.display = 'block';
    document.getElementById('kbListView').classList.add('active');
    document.getElementById('fileInput').value = '';
    loadKnowledgeBases();
}

// 设置拖拽上传
function setupDragDrop() {
    const uploadArea = document.getElementById('fileUpload');
    if (!uploadArea) {
        return;
    }

    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });

    uploadArea.addEventListener('dragleave', () => {
        uploadArea.classList.remove('dragover');
    });

    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        handleFiles(e.dataTransfer.files);
    });
}

function setupModalClose() {
    window.addEventListener('click', (e) => {
        if (e.target?.id === 'createKbModal') {
            closeCreateKbModal();
        }
        if (e.target?.id === 'fillFormModal') {
            closeFillFormModal();
        }
    });
}

// 处理文件选择
function handleFileSelect(event) {
    handleFiles(event.target.files);
}

// 处理多个文件上传
async function handleFiles(files) {
    if (!currentKB) {
        alert('请先选择知识库');
        return;
    }

    for (const file of Array.from(files)) {
        await uploadFile(file);
    }

    document.getElementById('fileInput').value = '';
}

// 上传单个文件
async function uploadFile(file) {
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    currentKB.files = currentKB.files || [];
    currentKB.files.push({
        id: tempId,
        name: file.name,
        size: file.size,
        type: file.type || '',
        status: 'uploading'
    });
    renderFileGrid();

    try {
        const formData = new FormData();
        formData.append('file', file);

        const response = await fetch(`${API_BASE}/api/knowledge-bases/${encodeURIComponent(currentKB.id)}/files`, {
            method: 'POST',
            body: formData
        });

        if (!response.ok) {
            const error = await safeParseJson(response);
            throw new Error(error?.error || '上传失败');
        }

        const fileItem = await response.json();
        currentKB.files = currentKB.files.filter(item => item.id !== tempId);
        currentKB.files.push(fileItem);
        renderFileGrid();
        updateFillFormButton();
    } catch (error) {
        console.error('文件上传失败:', error);
        const tempFile = currentKB.files.find(item => item.id === tempId);
        if (tempFile) {
            tempFile.status = 'failed';
            tempFile.errorMessage = error.message;
        }
        renderFileGrid();
        updateFillFormButton();
    }
}

// 渲染文件网格
function renderFileGrid() {
    const container = document.getElementById('fileGrid');
    const files = currentKB?.files || [];

    if (!files.length) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-file"></i>
                <p>暂无文件，请上传</p>
            </div>
        `;
        return;
    }

    container.innerHTML = files.map(file => {
        const icon = getFileIcon(file.type || '');
        const statusText = getStatusIcon(file.status);
        const failedClass = file.status === 'failed' ? 'file-card-failed' : '';
        const failedIconClass = file.status === 'failed' ? 'file-card-icon-failed' : '';

        return `
            <div class="file-card ${failedClass}">
                <div class="file-card-header">
                    <div class="file-card-icon ${failedIconClass}">
                        <i class="${icon}"></i>
                    </div>
                    <div class="file-card-info">
                        <div class="file-card-name">${escapeHtml(file.name)}</div>
                        <div class="file-card-meta">
                            ${formatFileSize(file.size || 0)} · ${statusText}
                        </div>
                        ${file.errorMessage ? `<div class="file-card-error">${escapeHtml(file.errorMessage)}</div>` : ''}
                    </div>
                </div>
                <div class="file-card-actions">
                    ${file.status === 'failed' ? `
                        <button class="btn btn-secondary" onclick="retryParseFile('${escapeSingleQuote(file.id)}')" title="重新识别">
                            <i class="fas fa-redo"></i>
                            重新识别
                        </button>
                    ` : ''}
                    <button class="btn-delete" onclick="deleteFile('${escapeSingleQuote(file.id)}')" title="删除">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

// 获取文件图标
function getFileIcon(type) {
    if (type.includes('pdf')) return 'fas fa-file-pdf';
    if (type.includes('word') || type.includes('document')) return 'fas fa-file-word';
    if (type.includes('image')) return 'fas fa-file-image';
    if (type.includes('excel') || type.includes('sheet')) return 'fas fa-file-excel';
    return 'fas fa-file';
}

// 获取状态图标
function getStatusIcon(status) {
    if (status === 'uploading') return '<span class="loading"></span> 解析中';
    if (status === 'completed') return '<i class="fas fa-check" style="color: var(--success);"></i> 已解析';
    if (status === 'failed') return '<i class="fas fa-times" style="color: var(--error);"></i> 失败';
    return '<i class="fas fa-clock" style="color: var(--text-muted);"></i> 未知';
}

// 格式化文件大小
function formatFileSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('zh-CN');
}

// 重新解析文件
async function retryParseFile(fileId) {
    const file = currentKB?.files?.find(item => item.id === fileId);
    if (!file) {
        return;
    }

    file.status = 'uploading';
    file.errorMessage = '';
    renderFileGrid();

    try {
        const response = await fetch(`${API_BASE}/api/knowledge-bases/${encodeURIComponent(currentKB.id)}/files/${encodeURIComponent(fileId)}/reparse`, {
            method: 'POST'
        });

        if (!response.ok) {
            const error = await safeParseJson(response);
            throw new Error(error?.error || '重新识别失败');
        }

        const updatedFile = await response.json();
        const index = currentKB.files.findIndex(item => item.id === fileId);
        if (index !== -1) {
            currentKB.files[index] = updatedFile;
        }

        renderFileGrid();
        updateFillFormButton();

        if (updatedFile.status === 'completed') {
            alert('重新识别成功');
        }
    } catch (error) {
        console.error('重新识别失败:', error);
        file.status = 'failed';
        file.errorMessage = error.message;
        renderFileGrid();
        updateFillFormButton();
        alert('重新识别失败: ' + error.message);
    }
}

// 删除文件
async function deleteFile(fileId) {
    if (!currentKB || !confirm('确定要删除这个文件吗？')) {
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/api/knowledge-bases/${encodeURIComponent(currentKB.id)}/files/${encodeURIComponent(fileId)}`, {
            method: 'DELETE'
        });

        if (!response.ok) {
            const error = await safeParseJson(response);
            throw new Error(error?.error || '删除失败');
        }

        currentKB.files = currentKB.files.filter(item => item.id !== fileId);
        renderFileGrid();
        updateFillFormButton();
    } catch (error) {
        console.error('删除文件失败:', error);
        alert('删除文件失败: ' + error.message);
    }
}

// 更新填表按钮状态
function updateFillFormButton() {
    const btn = document.getElementById('fillFormBtn');
    if (!btn) {
        return;
    }

    const hasFiles = !!currentKB && (currentKB.files || []).some(file => file.status === 'completed');
    btn.disabled = !hasFiles;
}

// 显示填表弹窗
function showFillFormModal() {
    if (!currentKB || !(currentKB.files || []).some(file => file.status === 'completed')) {
        alert('请先上传并成功解析至少一个文件');
        return;
    }

    document.getElementById('fillFormModal').classList.add('show');
    document.getElementById('fillResult').style.display = 'none';
    document.getElementById('fillProgress').style.display = 'none';
}

// 关闭填表弹窗
function closeFillFormModal() {
    document.getElementById('fillFormModal').classList.remove('show');
    document.getElementById('fillProgress').style.display = 'none';
    document.getElementById('fillResult').style.display = 'none';
    document.getElementById('wordInput').value = '';
    document.getElementById('progressBar').style.width = '0%';
    document.getElementById('progressBar').style.background = 'linear-gradient(90deg, var(--primary), var(--accent))';
    document.getElementById('progressText').textContent = '处理中...';
    document.getElementById('progressText').style.color = 'var(--text-muted)';
}

// 处理 Word 上传
async function handleWordUpload(event) {
    const file = event.target.files[0];
    if (!file) {
        return;
    }

    document.getElementById('fillProgress').style.display = 'block';
    document.getElementById('fillResult').style.display = 'none';
    document.getElementById('progressBar').style.width = '30%';
    document.getElementById('progressText').textContent = '正在分析表格结构...';
    document.getElementById('progressText').style.color = 'var(--text-muted)';
    document.getElementById('progressBar').style.background = 'linear-gradient(90deg, var(--primary), var(--accent))';

    try {
        const formData = new FormData();
        formData.append('file', file);

        const rawTexts = (currentKB.files || [])
            .filter(item => item.status === 'completed')
            .map(item => `文件: ${item.name}\n${item.rawText || ''}`)
            .join('\n\n---\n\n');

        formData.append('rawTexts', rawTexts);

        document.getElementById('progressBar').style.width = '60%';
        document.getElementById('progressText').textContent = '正在智能填写...';

        const response = await fetch(`${API_BASE}/api/fill-form-simple`, {
            method: 'POST',
            body: formData
        });

        if (!response.ok) {
            const error = await safeParseJson(response);
            throw new Error(error?.error || '填表失败');
        }

        const result = await response.json();

        document.getElementById('progressBar').style.width = '100%';
        document.getElementById('progressText').textContent = '填写完成！';

        setTimeout(() => {
            document.getElementById('fillProgress').style.display = 'none';
            document.getElementById('fillResult').style.display = 'block';
            document.getElementById('fillResult').innerHTML = `
                <div style="text-align: center;">
                    <i class="fas fa-check-circle" style="font-size: 3rem; color: var(--success); margin-bottom: 1rem;"></i>
                    <p style="color: var(--success); font-size: 1rem; font-weight: 600; margin-bottom: 0.5rem;">表单填写成功！</p>
                    <p style="font-size: 0.9rem; color: var(--text-muted); margin-bottom: 1.5rem;">
                        已填写 ${result.filledCount}/${result.totalFields} 个字段
                    </p>
                    <a href="${API_BASE}${result.downloadUrl}" class="download-link" download>
                        <i class="fas fa-download"></i>
                        下载填写完成的表单
                    </a>
                </div>
            `;
        }, 500);
    } catch (error) {
        console.error('填表失败:', error);
        document.getElementById('progressBar').style.width = '100%';
        document.getElementById('progressBar').style.background = 'linear-gradient(90deg, var(--error), #dc2626)';
        document.getElementById('progressText').textContent = '填表失败: ' + error.message;
        document.getElementById('progressText').style.color = 'var(--error)';
    }
}

async function safeParseJson(response) {
    try {
        return await response.json();
    } catch {
        return null;
    }
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeSingleQuote(value) {
    return String(value ?? '').replace(/'/g, '\\&#39;');
}

// 键盘快捷键
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeCreateKbModal();
        closeFillFormModal();
    }

    if (e.key === 'Enter' && document.getElementById('createKbModal').classList.contains('show')) {
        createKnowledgeBase();
    }
});
