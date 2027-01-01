/**
 * 比较两个语义化版本号 (Semantic Versioning)
 * @param {string} v1 - 版本号1
 * @param {string} v2 - 版本号2
 * @returns {number} -1: v1 < v2, 0: v1 == v2, 1: v1 > v2
 */
function compareVersions(v1, v2) {
    const clean = (v) => String(v).replace(/^[vV]/, '').split('-')[0]; // 去除 'v' 前缀和预发布后缀
    const parts1 = clean(v1).split('.').map(Number);
    const parts2 = clean(v2).split('.').map(Number);
    
    for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
        const num1 = parts1[i] || 0;
        const num2 = parts2[i] || 0;
        if (num1 > num2) return 1;
        if (num1 < num2) return -1;
    }
    return 0;
}

// 拉 GitHub 数据最多等这么久：超时就当这次检测失败，别让自动检查一直挂着，手动点检测也能及时出结果~
const GITHUB_FETCH_TIMEOUT = 10000;

// 带超时的 fetch：新版 WebView 用 AbortController 真取消请求，
// 老环境没有它就靠定时器兜底，反正到点一定给调用方一个结果的说~
function fetchGitHubWithTimeout(url, options, timeoutMs) {
    return new Promise(function (resolve, reject) {
        var settled = false;
        var controller = (typeof AbortController === "function") ? new AbortController() : null;
        var timer = setTimeout(function () {
            if (settled) { return; }
            settled = true;
            if (controller) {
                try { controller.abort(); } catch (e) { }
            }
            var err = new Error("timeout");
            err.isTimeout = true;
            reject(err);
        }, timeoutMs);
        var init = options || {};
        if (controller) {
            init = Object.assign({}, init, { signal: controller.signal });
        }
        try {
            if (typeof fetch !== "function") {
                throw new Error("fetch unavailable");
            }
            fetch(url, init).then(function (res) {
                if (settled) { return; }
                settled = true;
                clearTimeout(timer);
                resolve(res);
            }, function (err) {
                if (settled) { return; }
                settled = true;
                clearTimeout(timer);
                reject(err);
            });
        } catch (err) {
            if (settled) { return; }
            settled = true;
            clearTimeout(timer);
            reject(err);
        }
    });
}

/**
 * 检测 GitHub 项目是否为最新版本
 * @param {string} owner - 仓库所有者 (如 'Winnako155')
 * @param {string} repo - 仓库名称 (如 'Zundamon-Sprite-Editor')
 * @param {string} currentVersion - 当前本地版本号 (如 'v1.0.0')
 * @param {object} [options] - 可选配置
 * @param {string} [options.token] - GitHub Personal Access Token (用于提高 API 速率限制)
 * @returns {Promise<object>} 包含检测结果的对象
 */
async function checkGitHubVersion(owner, repo, currentVersion, options = {}) {
    const headers = new Headers({ 'Accept': 'application/vnd.github.v3+json' });
    if (options.token) {
        headers.append('Authorization', `token ${options.token}`);
    }

    try {
        // 优先尝试获取最新的 Release (这是最推荐的发布方式)
        let latestVersion = null;
        let releaseUrl = null;
        let releaseName = null;
        let releaseBody = null;

        const releaseRes = await fetchGitHubWithTimeout(
            `https://api.github.com/repos/${owner}/${repo}/releases/latest`,
            { headers },
            GITHUB_FETCH_TIMEOUT
        );
        
        if (releaseRes.ok) {
            const releaseData = await releaseRes.json();
            latestVersion = releaseData.tag_name;
            releaseUrl = releaseData.html_url;
            releaseName = releaseData.name || releaseData.tag_name; //版本标题
            releaseBody = releaseData.body || "";                   //版本介绍(Markdown 原文)
        } else if (releaseRes.status === 404) {
            // 如果没有 Release，则退而求其次获取最新的 Tag
            const tagRes = await fetchGitHubWithTimeout(
                `https://api.github.com/repos/${owner}/${repo}/tags?per_page=1`,
                { headers },
                GITHUB_FETCH_TIMEOUT
            );
            if (!tagRes.ok) throw new Error(`获取 Tags 失败: ${tagRes.status}`);
            
            const tags = await tagRes.json();
            if (tags.length > 0) {
                latestVersion = tags[0].name;
                releaseUrl = `https://github.com/${owner}/${repo}/tree/${latestVersion}`;
            }
        } else if (releaseRes.status === 403 || releaseRes.status === 429) {
            // GitHub 限流也当检测失败处理，交给 checkUpdate 决定要不要提示~
            throw new Error(`GitHub API 限流: ${releaseRes.status}`);
        } else {
            throw new Error(`GitHub API 请求失败: ${releaseRes.status}`);
        }

        if (!latestVersion) {
            return { 
                isUpToDate: true, 
                currentVersion, 
                latestVersion: null, 
                message: '该项目尚未发布任何版本或标签' 
            };
        }

        const isUpToDate = compareVersions(currentVersion, latestVersion) >= 0;

        return {
            isUpToDate,
            currentVersion,
            latestVersion,
            releaseUrl,
            releaseName,
            releaseBody,
            message: isUpToDate 
                ? '当前已是最新版本' 
                : `发现新版本: ${latestVersion}`
        };

    } catch (error) {
        console.error('版本检测出错:', error);
        const isTimeout = !!(error && error.isTimeout);
        return { 
            isUpToDate: null, 
            failed: true,
            timeout: isTimeout,
            currentVersion, 
            latestVersion: null, 
            message: isTimeout
                ? '检测更新超时'
                : `检测失败: ${error && error.message ? error.message : error}`
        };
    }
}