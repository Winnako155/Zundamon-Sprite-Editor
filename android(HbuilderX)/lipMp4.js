/*
 * 俊达萌立绘编辑器 · 离线 MP4 编码
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * 原来的 MP4 导出是「实时录屏」：开 MediaRecorder 抓着画布放一遍音频，
 * 音频多长就得等多久，还受 rAF 刷新率影响，帧率一高就掉帧。
 *
 * 这里换成离线编码：逐帧把画面画到离屏画布，交给 WebCodecs 的 VideoEncoder
 * 编码成 H.264，再自己封装成 MP4（moov + mdat）。整条链路不等音频播放，
 * 30 秒的音频通常几秒就能出片，帧数是精确的，不会因为掉帧变短。
 *
 * 依赖（全部浏览器原生）：VideoEncoder / VideoFrame / AudioEncoder / AudioData。
 * 不支持的环境（老 WebView、无安全上下文）由 lipSync.js 回退到原来的录制路径。
 *
 * 对外接口：
 *   lipMp4Probe(opts)          探测编码能力 → {video, audio, codec, reason}
 *   lipMp4EncodeOffline(opts)  离线编码 → {blob, frames, ms, width, height, hasAudio}
 */

(function () {
    'use strict';

    // ---------------- 小工具 ----------------

    // needAudio 缺省为 true；只出画面（CLI --no-audio）时不要求有音频编码器，
    // 有的 WebView 只给了 VideoEncoder，不该因此整条离线路径都被判成不可用
    function hasWebCodecs(needAudio) {
        if (typeof window.VideoEncoder === 'undefined' || typeof window.VideoFrame === 'undefined') { return false; }
        if (needAudio === false) { return true; }
        return typeof window.AudioEncoder !== 'undefined'
            && typeof window.AudioData !== 'undefined';
    }

    // 选一个当前分辨率能用的 H.264 编码器串。level 太大有些硬编不认，按面积逐级退。
    function pickAvcCodec(width, height, fps) {
        var mb = Math.ceil(width / 16) * Math.ceil(height / 16); // 宏块数
        var mbps = mb * fps;                                     // 每秒宏块数
        // 各 level 的宏块上限（见 H.264 附录 A 表 A-1）
        var levels = [
            { codec: 'avc1.42001f', mb: 8192, mbps: 98304 },    // 3.1 baseline
            { codec: 'avc1.4d0028', mb: 8192, mbps: 245760 },   // 4.0 main
            { codec: 'avc1.4d0032', mb: 8704, mbps: 522240 },   // 5.0 main
            { codec: 'avc1.4d0034', mb: 22080, mbps: 1044480 }  // 5.2 main
        ];
        for (var i = 0; i < levels.length; i++) {
            if (mb <= levels[i].mb && mbps <= levels[i].mbps) { return levels[i].codec; }
        }
        return levels[levels.length - 1].codec;
    }

    function yieldFrame() {
        return new Promise(function (r) { setTimeout(r, 0); });
    }

    // 把编码后的 chunk 拷成普通的 Uint8Array（chunk 本身会被回收）
    function chunkBytes(chunk) {
        var buf = new Uint8Array(chunk.byteLength);
        chunk.copyTo(buf);
        return buf;
    }

    // ---------------- MP4 封装 ----------------
    // 只封装这一种结构：ftyp + moov(mvhd, trak...) + mdat。
    // 样本按时间排序交错写进 mdat，moov 里用 stco 指到对应位置。

    function u8(v) { return new Uint8Array([v & 0xFF]); }
    function u16(v) { return new Uint8Array([(v >> 8) & 0xFF, v & 0xFF]); }
    function u32(v) {
        return new Uint8Array([(v >>> 24) & 0xFF, (v >>> 16) & 0xFF, (v >>> 8) & 0xFF, v & 0xFF]);
    }
    function u32Pair(a, b) {
        var out = new Uint8Array(8);
        out.set(u32(a), 0);
        out.set(u32(b), 4);
        return out;
    }
    function fourcc(s) {
        var out = new Uint8Array(4);
        for (var i = 0; i < 4; i++) { out[i] = s.charCodeAt(i); }
        return out;
    }
    function zero(n) { return new Uint8Array(n); }

    function concat(parts) {
        var size = 0;
        for (var i = 0; i < parts.length; i++) { size += parts[i].length; }
        var out = new Uint8Array(size);
        var at = 0;
        for (var j = 0; j < parts.length; j++) { out.set(parts[j], at); at += parts[j].length; }
        return out;
    }

    function box(type, parts) {
        var body = parts || [];
        var total = 8;
        for (var i = 0; i < body.length; i++) { total += body[i].length; }
        return concat([u32(total), fourcc(type)].concat(body));
    }

    function fullBox(type, version, flags, parts) {
        var head = u32(((version & 0xFF) << 24) | (flags & 0xFFFFFF));
        return box(type, [head].concat(parts || []));
    }

    // 统一矩阵（12.1 例）
    var MATRIX = concat([
        u32(0x00010000), u32(0), u32(0),
        u32(0), u32(0x00010000), u32(0),
        u32(0), u32(0), u32(0x40000000)
    ]);

    function makeFtyp() {
        return box('ftyp', [
            fourcc('isom'),
            u32(0x200),
            concat([fourcc('isom'), fourcc('iso2'), fourcc('avc1'), fourcc('mp41')])
        ]);
    }

    function makeMvhd(trackCount, durationMs) {
        return fullBox('mvhd', 0, 0, [
            u32(0), u32(0),                      // creation / modification time
            u32(1000), u32(durationMs),          // timescale = 1000，duration 单位毫秒
            u32(0x00010000),                      // rate 1.0
            u16(0x0100),                          // volume 1.0
            u16(0), zero(8),                      // reserved
            MATRIX,
            zero(24),                             // pre_defined
            u32(trackCount + 1)                   // next_track_ID
        ]);
    }

    function makeTkhd(trackId, durationMovie, isAudio, width, height) {
        return fullBox('tkhd', 0, 3, [
            u32(0), u32(0),
            u32(trackId), u32(0),
            u32(durationMovie),
            zero(8),
            u16(0), u16(0),                            // layer / alternate_group
            u16(isAudio ? 0x0100 : 0),                 // 只有音轨有 volume
            u16(0),
            MATRIX,
            u32(width * 65536), u32(height * 65536)    // 16.16 定点；音轨填 0
        ]);
    }

    function makeMdhd(timescale, durationTs) {
        return fullBox('mdhd', 0, 0, [
            u32(0), u32(0),
            u32(timescale), u32(durationTs),
            u16(0x55C4), // 'und'：语言未定义
            u16(0)
        ]);
    }

    function makeHdlr(kind, name) {
        var chars = [];
        for (var i = 0; i < name.length; i++) { chars.push(u8(name.charCodeAt(i))); }
        chars.push(u8(0));
        return fullBox('hdlr', 0, 0, [
            u32(0), fourcc(kind), zero(12), concat(chars)
        ]);
    }

    function makeDinf() {
        return box('dinf', [
            fullBox('dref', 0, 0, [u32(1), fullBox('url ', 0, 1, [])])
        ]);
    }

    // 运行时长表：把等长的重复项压成一段（count, delta）
    function makeStts(deltas) {
        var runs = [];
        for (var i = 0; i < deltas.length; i++) {
            var last = runs[runs.length - 1];
            if (last && last.delta === deltas[i]) { last.count++; }
            else { runs.push({ count: 1, delta: deltas[i] }); }
        }
        var parts = [u32(runs.length)];
        for (var j = 0; j < runs.length; j++) { parts.push(u32Pair(runs[j].count, runs[j].delta)); }
        return fullBox('stts', 0, 0, parts);
    }

    function makeStss(sampleCount, isKey) {
        var list = [];
        for (var i = 0; i < sampleCount; i++) { if (isKey[i]) { list.push(i + 1); } }
        if (!list.length) {
            // 至少要有一个同步样本，否则播放器会黑屏
            list = [1];
        }
        var parts = [u32(list.length)];
        for (var j = 0; j < list.length; j++) { parts.push(u32(list[j])); }
        return fullBox('stss', 0, 0, parts);
    }

    // 合成偏移表：解码顺序和显示顺序不一致（编码器出了 B 帧）时必须写，
    // 否则播放器按解码顺序显示，画面会来回跳。offset 可能为负 → version 1（有符号）
    function makeCtts(offsets) {
        var grows = [];
        for (var i = 0; i < offsets.length; i++) {
            var last = grows[grows.length - 1];
            if (last && last.offset === offsets[i]) { last.count++; }
            else { grows.push({ count: 1, offset: offsets[i] }); }
        }
        var signed = false;
        for (var c = 0; c < offsets.length; c++) { if (offsets[c] < 0) { signed = true; break; } }
        var parts = [u32(grows.length)];
        for (var j = 0; j < grows.length; j++) { parts.push(u32Pair(grows[j].count, signed ? (grows[j].offset >>> 0) : grows[j].offset)); }
        return fullBox('ctts', signed ? 1 : 0, 0, parts);
    }

    // 编辑表：把编码器前瞻（AAC 的 encoder delay / Opus 的 PreSkip）从开头跳掉，
    // 不然音轨会比画面早十几毫秒，长音频上口型会整体偏。
    function makeEdts(durMovieMs, mediaTime) {
        return box('edts', [
            fullBox('elst', 0, 0, [
                u32(1),
                u32(durMovieMs),
                u32(mediaTime & 0xFFFFFFFF),
                u16(0x0001), u16(0)
            ])
        ]);
    }

    function makeStbl(stsdEntry, deltas, sizes, offsets, isKey, needStss, cttsOffsets) {
        // 每个样本单独一个 chunk：stco 直接对应每个样本的偏移，最省事也最好查
        var stsc = fullBox('stsc', 0, 0, [
            u32(1),          // entry_count
            u32(1),          // first_chunk
            u32(1),          // samples_per_chunk
            u32(1)           // sample_description_index
        ]);

        var szParts = [u32(0), u32(sizes.length)];
        for (var i = 0; i < sizes.length; i++) { szParts.push(u32(sizes[i])); }
        var stsz = fullBox('stsz', 0, 0, szParts);

        var useCo64 = false;
        for (var c = 0; c < offsets.length; c++) { if (offsets[c] > 0xFFFFFFFF) { useCo64 = true; break; } }
        var coParts = [u32(offsets.length)];
        for (var o = 0; o < offsets.length; o++) {
            if (useCo64) { coParts.push(u32Pair(Math.floor(offsets[o] / 0x100000000), offsets[o] >>> 0)); }
            else { coParts.push(u32(offsets[o])); }
        }
        var offsetBox = useCo64 ? fullBox('co64', 0, 0, coParts) : fullBox('stco', 0, 0, coParts);

        // 顺序按惯例：stsd → stts → stss → stsc → stsz → stco
        var children = [fullBox('stsd', 0, 0, [u32(1), stsdEntry]), makeStts(deltas)];
        if (cttsOffsets && cttsOffsets.length) {
            var hasOffset = false;
            for (var ci = 0; ci < cttsOffsets.length; ci++) { if (cttsOffsets[ci] !== 0) { hasOffset = true; break; } }
            if (hasOffset) { children.push(makeCtts(cttsOffsets)); }
        }
        if (needStss) { children.push(makeStss(sizes.length, isKey)); }
        children.push(stsc, stsz, offsetBox);
        return box('stbl', children);
    }

    // avc1：H.264 样本描述，avcC 就是 VideoEncoder 给的 decoderConfig.description
    function makeAvc1Entry(width, height, avcC) {
        var compName = new Uint8Array(32);
        var name = 'zunzun mp4';
        compName[0] = name.length;
        for (var i = 0; i < name.length; i++) { compName[i + 1] = name.charCodeAt(i); }

        var head = concat([
            zero(6), u16(1),                    // reserved + data_reference_index
            u16(0), u16(0), zero(12),           // pre_defined / reserved / pre_defined[3]
            u16(width), u16(height),
            u32(0x00480000), u32(0x00480000),   // 72dpi
            u32(0), u16(1),                     // reserved / frame_count
            compName,
            u16(0x0018),                        // depth 24
            u16(0xFFFF)                         // pre_defined = -1
        ]);
        return box('avc1', [head, box('avcC', [avcC])]);
    }

    // esds：AAC 的 AudioSpecificConfig 挂在 DecoderSpecificInfo 里
    function makeEsds(asc, bitrate) {
        // 描述符长度用 4 字节展开式（高位全 1），省得算 1/2/3 字节的分支
        function descLen(n) { return new Uint8Array([0x80, 0x80, 0x80, n & 0x7F]); }
        function tag(t, payload) {
            return concat([u8(t), descLen(payload.length), payload]);
        }
        var dsi = tag(0x05, asc);
        var dcd = tag(0x04, concat([
            u8(0x40),           // Audio ISO/IEC 14496-3
            u8(0x15),           // audio stream
            new Uint8Array([0, 0, 0]),      // bufferSizeDB
            u32(bitrate), u32(bitrate),
            dsi
        ]));
        var sl = tag(0x06, u8(0x02));
        var es = tag(0x03, concat([u16(1), u8(0), dcd, sl]));
        return fullBox('esds', 0, 0, [es]);
    }

    function makeMp4aEntry(channels, sampleRate, asc, bitrate) {
        return box('mp4a', [concat([
            zero(6), u16(1),            // reserved + data_reference_index
            zero(8),                    // reserved
            u16(channels), u16(16),     // channelcount / samplesize
            u16(0), u16(0),
            u32(sampleRate << 16)       // 16.16 定点采样率
        ]), makeEsds(asc, bitrate)]);
    }

    // Opus 的样本描述：'Opus' + dOps（ETSI TS 126 244 附录 B）
    // 有些内核（Chromium 上游构建、部分 WebView）没编 AAC 的能力，这时候退回 Opus，
    // 仍是 MP4 容器，Chrome / ffmpeg / 大部分播放器都能放。
    function makeOpusEntry(channels, sampleRate, preskip) {
        var dOps = box('dOps', [
            concat([
                u8(0),                       // Version
                u8(channels),                // OutputChannelCount
                // PreSkip：优先用编码器 OpusHead 里给的真实值，读不到才退回 312
                u16(preskip || 312),
                u32(48000),                  // InputSampleRate
                u16(0),                      // OutputGain
                u8(0)                        // ChannelMappingFamily = 0（单/双声道）
            ])
        ]);
        return box('Opus', [concat([
            zero(6), u16(1),
            zero(8),
            u16(channels), u16(16),
            u16(0), u16(0),
            u32(sampleRate << 16)
        ]), dOps]);
    }

    // AudioEncoder 有时不给 description，这里按 AAC-LC 自己拼一个 2 字节 ASC
    function buildAsc(sampleRate, channels) {
        var rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
        var idx = rates.indexOf(sampleRate);
        if (idx < 0) { idx = 4; }
        var objType = 2; // AAC-LC
        var v = (objType << 11) | (idx << 7) | ((channels & 0x0F) << 3);
        var out = new Uint8Array(2);
        out[0] = (v >> 8) & 0xFF;
        out[1] = v & 0xFF;
        return out;
    }

    /**
     * 组装 MP4。
     * @param {object} spec
     *   video: {samples:[{data,ts,dur,key}], timescale, width, height, avcC, durationTs}
     *   audio: {samples:[{data,ts,dur}], timescale, sampleRate, channels, asc, bitrate, durationTs} | null
     */
    function buildMp4(spec) {
        var video = spec.video;
        var audio = spec.audio || null;

        // 1. 按时间（DTS）交错排列所有样本
        var order = [];
        var vi = 0;
        var ai = 0;
        while (vi < video.samples.length || (audio && ai < audio.samples.length)) {
            var vNext = vi < video.samples.length ? video.samples[vi].ts : Infinity;
            var aNext = audio && ai < audio.samples.length ? audio.samples[ai].ts : Infinity;
            if (vNext <= aNext) { order.push({ kind: 'v', idx: vi++ }); }
            else { order.push({ kind: 'a', idx: ai++ }); }
        }

        var payloadSize = 0;
        for (var i = 0; i < order.length; i++) {
            var it = order[i];
            payloadSize += it.kind === 'v' ? video.samples[it.idx].data.length : audio.samples[it.idx].data.length;
        }

        // 2. 先按占位偏移算一遍 moov，拿到它的长度（长度和偏移无关，可以二次填）
        function assemble(baseOffset) {
            var vSizes = [];
            var vOffsets = [];
            var vDeltas = [];
            var vKeys = [];
            var aSizes = [];
            var aOffsets = [];
            var aDeltas = [];
            var at = baseOffset;
            // 视频按「解码顺序」写样本（就是编码器输出的顺序，没有 B 帧时等于显示顺序）：
            // 重排成显示顺序会让 B 帧的参考关系错位，播放花屏。帧长取固定值，
            // 显示时间与解码时间的差写进 ctts。
            var vn = video.samples.length;
            var vBaseDur = Math.max(1, Math.round(video.durationTs / Math.max(1, vn)));
            var vCtts = [];
            for (var k = 0; k < order.length; k++) {
                var it = order[k];
                if (it.kind === 'v') {
                    var vs = video.samples[it.idx];
                    var seq = vDeltas.length;   // 该样本在本轨里的序号（解码顺序）
                    var dtsTs = seq * vBaseDur;
                    var ptsTs = Math.round(vs.ts * video.timescale / 1e6);
                    vSizes.push(vs.data.length);
                    vOffsets.push(at);
                    vDeltas.push(seq === vn - 1 ? Math.max(1, video.durationTs - dtsTs) : vBaseDur);
                    vCtts.push(ptsTs - dtsTs);
                    vKeys.push(!!vs.key);
                }
                else {
                    var as = audio.samples[it.idx];
                    aSizes.push(as.data.length);
                    aOffsets.push(at);
                    aDeltas.push(as.durTs);
                }
                at += it.kind === 'v' ? video.samples[it.idx].data.length : audio.samples[it.idx].data.length;
            }

            var videoDurMovie = Math.round(video.durationTs / video.timescale * 1000);
            var audioDurMovie = audio ? Math.round(audio.durationTs / audio.timescale * 1000) : 0;
            var movieDur = Math.max(videoDurMovie, audioDurMovie);

            var traks = [];

            // --- 视频轨 ---
            traks.push(box('trak', [
                makeTkhd(1, videoDurMovie, false, video.width, video.height),
                box('mdia', [
                    makeMdhd(video.timescale, video.durationTs),
                    makeHdlr('vide', 'VideoHandler'),
                    box('minf', [
                        fullBox('vmhd', 0, 1, [u16(0), u16(0), u16(0), u16(0)]),
                        makeDinf(),
                        makeStbl(makeAvc1Entry(video.width, video.height, video.avcC),
                            vDeltas, vSizes, vOffsets, vKeys, true, vCtts)
                    ])
                ])
            ]));

            // --- 音频轨 ---
            if (audio) {
                var audioEntry = audio.codec === 'opus'
                    ? makeOpusEntry(audio.channels, audio.sampleRate, audio.preskip)
                    : makeMp4aEntry(audio.channels, audio.sampleRate, audio.asc, audio.bitrate);
                // 编码器前瞻要跳掉：AAC 默认 1024 个样本，Opus 用 OpusHead 里的 PreSkip
                var priming = 0;
                if (audio.codec === 'opus') { priming = audio.preskip || 312; }
                else { priming = audio.priming || 1024; }
                var aDurMovie = audioDurMovie;
                if (priming > 0) {
                    aDurMovie = Math.max(1, Math.round((audio.durationTs - priming) / audio.timescale * 1000));
                }
                traks.push(box('trak', [
                    makeTkhd(2, audioDurMovie, true, 0, 0),
                    priming > 0 ? makeEdts(aDurMovie, priming) : zero(0),
                    box('mdia', [
                        makeMdhd(audio.timescale, audio.durationTs),
                        makeHdlr('soun', 'SoundHandler'),
                        box('minf', [
                            fullBox('smhd', 0, 0, [u16(0), u16(0)]),
                            makeDinf(),
                            makeStbl(audioEntry,
                                aDeltas, aSizes, aOffsets, [], false)
                        ])
                    ])
                ]));
            }

            var moov = box('moov', [makeMvhd(traks.length, movieDur)].concat(traks));
            return { moov: moov, order: order, audioDurMovie: audioDurMovie };
        }

        var ftyp = makeFtyp();
        var probe = assemble(0);
        // mdat 头 8 字节；真实偏移 = ftyp + moov + 8
        var baseOffset = ftyp.length + probe.moov.length + 8;
        var final = assemble(baseOffset);

        // 3. mdat 不再拼成一整块：头 8 字节 + 各样本原始字节直接当成 Blob 的零件，
        //    1080p 长音频时省掉一份和视频等大的 Uint8Array（原来这里最容易 OOM）
        var mdatParts = [u32(8 + payloadSize), fourcc('mdat')];
        for (var m = 0; m < final.order.length; m++) {
            var item = final.order[m];
            mdatParts.push(item.kind === 'v' ? video.samples[item.idx].data : audio.samples[item.idx].data);
        }
        var parts = [ftyp, final.moov].concat(mdatParts);
        // partsOnly：手机端直接按零件流式写盘，别再造一份 Blob（Blob 会把数据再拷一遍）
        if (spec.partsOnly) { return { blob: null, parts: parts }; }
        var blob = new Blob(parts, { type: 'video/mp4' });
        return { blob: blob, parts: parts };
    }

    // ---------------- 编码驱动 ----------------

    /** 探测当前环境能不能离线出 MP4 */
    async function lipMp4Probe(opts) {
        var o = opts || {};
        var width = Math.max(2, Math.round(o.width || 480) & ~1);
        var height = Math.max(2, Math.round(o.height || 720) & ~1);
        var fps = o.fps || 30;
        var result = { video: false, audio: false, codec: '', reason: '' };
        if (!hasWebCodecs(false)) {
            result.reason = '当前环境没有 WebCodecs';
            return result;
        }
        var codec = pickAvcCodec(width, height, fps);
        try {
            var v = await VideoEncoder.isConfigSupported({
                codec: codec, width: width, height: height,
                bitrate: Math.max(200000, Math.round(width * height * fps * 0.1)),
                framerate: fps
            });
            if (!v.supported && codec !== 'avc1.42001f') {
                v = await VideoEncoder.isConfigSupported({
                    codec: 'avc1.42001f', width: width, height: height,
                    bitrate: Math.max(200000, Math.round(width * height * fps * 0.1)),
                    framerate: fps
                });
                if (v.supported) { codec = 'avc1.42001f'; }
            }
            result.video = !!(v && v.supported);
            result.codec = codec;
            if (!result.video) { result.reason = '这台设备的 H.264 编码器不支持该尺寸'; }
        } catch (e) {
            result.reason = 'H.264 编码器探测失败：' + (e.message || e);
        }
        if (result.video && o.audio !== false) {
            var channels = o.channels || 2;
            var sampleRate = o.sampleRate || 48000;
            // 没显式给声道 / 采样率时，以上面已经解码好的音频为准
            if (typeof lipState !== 'undefined' && lipState && lipState.audioBuffer) {
                channels = lipState.audioBuffer.numberOfChannels || channels;
                sampleRate = lipState.audioBuffer.sampleRate || sampleRate;
            }
            try {
                var a = await AudioEncoder.isConfigSupported({
                    codec: 'mp4a.40.2', sampleRate: sampleRate,
                    numberOfChannels: channels, bitrate: 128000
                });
                if (a && a.supported) {
                    result.audio = true;
                    result.audioCodec = 'aac';
                } else {
                    // 没有 AAC 编码器（Chromium 上游构建、部分 WebView）就用 Opus 顶上
                    var o2 = await AudioEncoder.isConfigSupported({
                        codec: 'opus', sampleRate: 48000, numberOfChannels: channels, bitrate: 96000
                    });
                    result.audio = !!(o2 && o2.supported);
                    result.audioCodec = result.audio ? 'opus' : '';
                    if (!result.audio) { result.reason = '当前环境没有可用的音频编码器，音轨需要另外封装'; }
                }
            } catch (e2) {
                result.reason = '音频编码器探测失败：' + (e2.message || e2);
            }
        }
        return result;
    }

    // 重采样：Opus 只认 8/12/16/24/48k，44.1k 的素材要先转成 48k
    async function resampleAudio(buffer, rate) {
        var frames = Math.max(1, Math.ceil(buffer.duration * rate));
        var off = new OfflineAudioContext(buffer.numberOfChannels, frames, rate);
        var node = off.createBufferSource();
        node.buffer = buffer;
        node.connect(off.destination);
        node.start();
        return await off.startRendering();
    }

    /**
     * 把 AudioBuffer 编成 MP4 里的音轨。
     * AAC 优先（最通用）；内核没有 AAC 编码器时退回 Opus（仍是 MP4，Chrome / ffmpeg 都能放）。
     * 两种都不可用时返回 null，调用方自己决定是出无声片还是退回录制。
     */
    async function encodeAudioTrack(buffer, onProgress) {
        var channels = Math.min(2, buffer.numberOfChannels);
        var rate = buffer.sampleRate;
        var codec = '';

        try {
            var aac = await AudioEncoder.isConfigSupported({
                codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: channels, bitrate: 128000
            });
            if (aac && aac.supported) { codec = 'aac'; }
        } catch (e) { }
        if (!codec) {
            try {
                var opus = await AudioEncoder.isConfigSupported({
                    codec: 'opus', sampleRate: 48000, numberOfChannels: channels, bitrate: 96000
                });
                if (opus && opus.supported) { codec = 'opus'; }
            } catch (e2) { }
        }
        if (!codec) { return null; }

        var src = buffer;
        var targetRate = rate;
        if (codec === 'opus' && rate !== 48000) {
            src = await resampleAudio(buffer, 48000);
            targetRate = 48000;
        }
        var bitrate = codec === 'opus' ? 96000 : 128000;

        var samples = [];
        var asc = null;
        var dOpsPreSkip = 0;   // Opus 的真实前瞻从 OpusHead 里读，别写死 312
        var err = null;
        var enc = new AudioEncoder({
            output: function (chunk, meta) {
                if (meta && meta.decoderConfig && meta.decoderConfig.description && !asc) {
                    asc = new Uint8Array(meta.decoderConfig.description);
                    // OpusHead：magic(8) ver(1) channels(1) preskip(2, LE)
                    if (codec === 'opus' && asc.length >= 12 && asc[0] === 0x4F && asc[1] === 0x70) {
                        dOpsPreSkip = asc[10] | (asc[11] << 8);
                    }
                }
                samples.push({ data: chunkBytes(chunk), ts: chunk.timestamp, dur: chunk.duration || 0 });
            },
            error: function (e) { err = e; }
        });
        enc.configure({ codec: codec === 'opus' ? 'opus' : 'mp4a.40.2', sampleRate: targetRate, numberOfChannels: channels, bitrate: bitrate });

        // 一次性喂 4096 帧：按平面拼好再塞 AudioData（f32-planar 的 data 就是各声道依次拼接）
        var chunkFrames = 4096;
        var planes = [];
        for (var ch = 0; ch < channels; ch++) { planes.push(src.getChannelData(ch)); }
        var totalFrames = src.length;
        for (var off = 0; off < totalFrames; off += chunkFrames) {
            if (err) { throw new Error('音频编码失败：' + (err.message || err)); }
            var n = Math.min(chunkFrames, totalFrames - off);
            var data = new Float32Array(n * channels);
            for (var pc = 0; pc < channels; pc++) { data.set(planes[pc].subarray(off, off + n), pc * n); }
            var ad = new AudioData({
                format: 'f32-planar',
                sampleRate: targetRate,
                numberOfFrames: n,
                numberOfChannels: channels,
                timestamp: Math.round(off * 1e6 / targetRate),
                data: data
            });
            enc.encode(ad);
            ad.close();
            if (enc.encodeQueueSize > 8) { await yieldFrame(); }
            if (onProgress && totalFrames > 0) { onProgress(off / totalFrames); }
        }
        await enc.flush();
        enc.close();
        if (err) { throw new Error('音频编码失败：' + (err.message || err)); }
        if (!samples.length) { return null; }

        samples.sort(function (a, b) { return a.ts - b.ts; });
        var out = [];
        var defaultDur = codec === 'opus' ? 0.02 : 0.0213;   // 一帧 20ms / 1024 样本
        for (var i = 0; i < samples.length; i++) {
            var s = samples[i];
            var next = i + 1 < samples.length ? samples[i + 1].ts : s.ts + (s.dur || defaultDur * 1e6);
            out.push({
                data: s.data,
                ts: s.ts,
                durTs: Math.max(1, Math.round((next - s.ts) * targetRate / 1e6))
            });
        }
        return {
            samples: out,
            codec: codec,
            timescale: targetRate,
            sampleRate: targetRate,
            channels: channels,
            asc: codec === 'aac' ? (asc || buildAsc(targetRate, channels)) : null,
            bitrate: bitrate,
            // 编码器前瞻：elst 会把它跳掉，dOps 里的 PreSkip 也用同一个值
            preskip: codec === 'opus' ? (dOpsPreSkip || 312) : 0,
            priming: codec === 'aac' ? 1024 : 0,
            durationTs: Math.round(src.duration * targetRate)
        };
    }

    /**
     * 离线把整条音频渲染成 MP4。
     *
     * @param {object} opts
     *   width / height / fps / bg        画面参数（bg 为 null 时透明底，MP4 不支持，会填黑）
     *   bitrate                          视频码率，缺省按 宽×高×fps×0.1
     *   audio                            false 时只出画面（CLI 再拿 ffmpeg 封音频）
     *   onProgress(pct, text, stagePct)   0~1 总进度 / 阶段文案 / 当前阶段自己的 0~1 进度
     *   shouldCancel()                   返回 true 时中止
     */
    async function lipMp4EncodeOffline(opts) {
        var o = opts || {};
        if (!hasWebCodecs(o.audio !== false)) {
            throw new Error(o.audio === false
                ? '当前环境没有 WebCodecs，无法离线编码'
                : '当前环境缺音频编码器（AudioEncoder / AudioData），加 --no-audio 只出画面，或换实时录制');
        }
        if (!lipState.envelope) { throw new Error('请先选择一段音频'); }

        var fps = Math.max(1, Math.min(120, o.fps || lipGetExportFps()));
        var width = Math.max(2, Math.round(o.width || 480) & ~1);
        var height = Math.max(2, Math.round(o.height || 720) & ~1);
        var bg = o.bg === undefined ? (document.getElementById('input_lipMp4Bg') || {}).value || '#0000FF' : o.bg;
        var duration = lipState.duration || 0;
        var total = Math.max(1, Math.round(duration * fps));
        var started = performance.now();
        var report = o.onProgress || function () { };
        var cancelled = function () { return !!(o.shouldCancel && o.shouldCancel()); };

        // 1. 离屏画布：整条视频所有帧都从这里出
        var canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        var ctx = canvas.getContext('2d', { alpha: false });

        // 2. 视频编码器：探测结果直接沿用（o.codec），别在这里另挑一个——
        //    否则会出现「探测说 avc1.42001f 能用 → 编码时选了 level 5.0 → 硬编不认」的白跑
        var bitrate = o.bitrate || Math.max(300000, Math.round(width * height * fps * 0.1));
        var codec = o.codec || pickAvcCodec(width, height, fps);
        var wantedCodec = codec;
        var codecOk = false;
        var tryList = [codec];
        var altCodec = pickAvcCodec(width, height, fps);
        if (altCodec !== codec) { tryList.push(altCodec); }
        if (codec !== 'avc1.42001f') { tryList.push('avc1.42001f'); }
        for (var ci = 0; ci < tryList.length; ci++) {
            try {
                var sup = await VideoEncoder.isConfigSupported({
                    codec: tryList[ci], width: width, height: height, bitrate: bitrate, framerate: fps
                });
                if (sup && sup.supported) { codec = tryList[ci]; codecOk = true; break; }
            } catch (eSup) { }
        }
        if (!codecOk) {
            throw new Error('这台设备的 H.264 编码器不支持当前尺寸（试过 ' + tryList.join(' / ') + '）');
        }
        if (codec !== wantedCodec) {
            console.warn('离线编码：探测给的 ' + wantedCodec + ' 不被支持，改用 ' + codec);
        }
        var videoSamples = [];
        var avcC = null;
        var encError = null;

        var encoder = new VideoEncoder({
            output: function (chunk, meta) {
                if (meta && meta.decoderConfig && meta.decoderConfig.description && !avcC) {
                    avcC = new Uint8Array(meta.decoderConfig.description);
                }
                videoSamples.push({
                    data: chunkBytes(chunk),
                    ts: chunk.timestamp,
                    dur: chunk.duration || Math.round(1e6 / fps),
                    key: chunk.type === 'key'
                });
            },
            error: function (e) { encError = e; }
        });
        encoder.configure({
            codec: codec,
            width: width,
            height: height,
            bitrate: bitrate,
            framerate: fps,
            latencyMode: 'quality',
            avc: { format: 'avc' }   // 要 avcC，MP4 里存的就是这种
        });

        // 3. 逐帧渲染 + 编码；编码队列积压时让出主线程，避免界面卡死
        var keyEvery = Math.max(1, Math.round(fps * 2));
        for (var i = 0; i < total; i++) {
            if (encError) { throw new Error('视频编码失败：' + (encError.message || encError)); }
            if (cancelled()) {
                try { encoder.close(); } catch (eClose) { }
                throw new Error('已取消导出');
            }
            var t = i / fps;
            lipDrawScene(ctx, width, height, lipOpennessAt(t), bg, t);
            var frame = new VideoFrame(canvas, {
                timestamp: Math.round(i * 1e6 / fps),
                duration: Math.round(1e6 / fps)
            });
            encoder.encode(frame, { keyFrame: i % keyEvery === 0 });
            frame.close();
            if (encoder.encodeQueueSize > 8) { await yieldFrame(); }
            else if (i % 12 === 0) { await yieldFrame(); }
            if (i % Math.max(1, Math.round(total / 50)) === 0) {
                // 第三参是当前阶段自己的进度（0~1），界面进度条拿它画「当前进度」
                report(0.85 * (i / total), '离线渲染 ' + Math.round(i / total * 100) + '%', i / total);
            }
        }
        if (cancelled()) {
            try { encoder.close(); } catch (eClose2) { }
            throw new Error('已取消导出');
        }
        await encoder.flush();
        encoder.close();
        if (encError) { throw new Error('视频编码失败：' + (encError.message || encError)); }
        if (!videoSamples.length) { throw new Error('没有编码出任何视频帧'); }
        if (!avcC) {
            throw new Error('编码器没有返回 avcC 参数，无法封装 MP4（换一台设备或改用录制模式）');
        }

        report(0.85, '视频编码完成，正在封装...', 1);

        // 4. 时间基换算：视频用 90000，音频用采样率
        var videoTimescale = 90000;
        // 保持编码器输出的解码顺序，不再按显示时间重排：硬件编码器一旦出 B 帧，
        // 重排会让参考帧对不上。显示顺序由 ctts 描述，运动更顺且不会花屏。
        var vSamples = [];
        for (var v = 0; v < videoSamples.length; v++) {
            var s = videoSamples[v];
            vSamples.push({
                data: s.data,
                ts: s.ts,
                durTs: Math.max(1, Math.round((s.dur || Math.round(1e6 / fps)) * videoTimescale / 1e6)),
                key: s.key
            });
        }
        var videoDurationTs = Math.round(total * 1e6 / fps * videoTimescale / 1e6);

        // 5. 音频（可选）：AAC 优先，没有就 Opus；都编不了就出无声片
        var audioSpec = null;
        var hasAudio = false;
        if (o.audio !== false && lipState.audioBuffer && !cancelled()) {
            try {
                audioSpec = await encodeAudioTrack(lipState.audioBuffer, function (pct) {
                    report(0.85 + 0.1 * pct, '音频编码 ' + Math.round(pct * 100) + '%', pct);
                });
                hasAudio = !!audioSpec;
            } catch (eAudio) {
                // 音频编不了不算致命：没声音的片子也比导不出来强，调用方会提示
                console.warn('离线音频编码失败，将导出无声视频', eAudio);
                audioSpec = null;
                hasAudio = false;
            }
        }

        report(0.95, '正在封装 MP4...', 1);
        var partsOnly = !!o.partsOnly;
        var blob = buildMp4({
            partsOnly: partsOnly,
            video: {
                samples: vSamples,
                timescale: videoTimescale,
                width: width,
                height: height,
                avcC: avcC,
                durationTs: videoDurationTs
            },
            audio: audioSpec
        });

        report(1, 'MP4 已生成', 1);
        var bytes = 0;
        for (var bi = 0; bi < blob.parts.length; bi++) { bytes += blob.parts[bi].length; }
        return {
            blob: blob.blob,
            parts: blob.parts,
            frames: vSamples.length,
            width: width,
            height: height,
            hasAudio: hasAudio,
            codec: codec,
            ms: Math.round(performance.now() - started),
            bytes: bytes
        };
    }

    window.lipMp4Probe = lipMp4Probe;
    window.lipMp4EncodeOffline = lipMp4EncodeOffline;
})();
