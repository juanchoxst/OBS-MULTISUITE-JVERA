#pragma once

#include <QByteArray>
#include <QString>
#ifdef QT_GUI_LIB
#include <QColor>
#include <QPainter>
#include <QPixmap>
#endif

#include <algorithm>
#include <array>
#include <cstdint>
#include <vector>

namespace jvera::core {

struct QrMatrix {
    int size = 0;
    std::vector<uint8_t> modules; // size * size, 1 = dark, 0 = light

    bool at(int r, int c) const
    {
        return r >= 0 && r < size && c >= 0 && c < size && modules[static_cast<size_t>(r * size + c)] != 0;
    }
};

namespace detail {

struct QrVerSpec {
    int ecPerBlock;
    int g1Blocks;
    int g1Data;
    int g2Blocks;
    int g2Data;
    std::array<int, 3> align;
    int alignCount;
};

inline const QrVerSpec *qrVerSpecM(int ver)
{
    static constexpr std::array<QrVerSpec, 10> kSpecs = {{
        {10, 1, 16, 0,  0, {0,  0,  0}, 0}, // V1
        {16, 1, 28, 0,  0, {6, 18,  0}, 2}, // V2
        {26, 1, 44, 0,  0, {6, 22,  0}, 2}, // V3
        {18, 2, 32, 0,  0, {6, 26,  0}, 2}, // V4
        {24, 2, 43, 0,  0, {6, 30,  0}, 2}, // V5
        {16, 4, 27, 0,  0, {6, 34,  0}, 2}, // V6
        {18, 4, 31, 0,  0, {6, 22, 38}, 3}, // V7
        {22, 2, 38, 2, 39, {6, 24, 42}, 3}, // V8
        {22, 3, 36, 2, 37, {6, 26, 46}, 3}, // V9
        {26, 4, 43, 1, 44, {6, 28, 50}, 3}, // V10
    }};
    if (ver < 1 || ver > 10) return nullptr;
    return &kSpecs[static_cast<size_t>(ver - 1)];
}

struct GaloisTables {
    std::array<uint8_t, 512> exp{};
    std::array<uint8_t, 256> log{};
    GaloisTables()
    {
        int x = 1;
        for (int i = 0; i < 255; ++i) {
            exp[static_cast<size_t>(i)] = static_cast<uint8_t>(x);
            log[static_cast<size_t>(x)] = static_cast<uint8_t>(i);
            x <<= 1;
            if (x & 0x100) x ^= 0x11D;
        }
        for (int i = 255; i < 512; ++i) {
            exp[static_cast<size_t>(i)] = exp[static_cast<size_t>(i - 255)];
        }
    }
    uint8_t mul(uint8_t a, uint8_t b) const
    {
        if (a == 0 || b == 0) return 0;
        return exp[static_cast<size_t>(log[a]) + static_cast<size_t>(log[b])];
    }
};

inline const GaloisTables &gf()
{
    static const GaloisTables kGf;
    return kGf;
}

inline std::vector<uint8_t> rsComputeEcc(const uint8_t *data, size_t len, int ecLen)
{
    const auto &g = gf();
    std::vector<uint8_t> poly = {1};
    for (int i = 0; i < ecLen; ++i) {
        std::vector<uint8_t> next(poly.size() + 1, 0);
        const uint8_t factor = g.exp[static_cast<size_t>(i)];
        for (size_t j = 0; j < poly.size(); ++j) {
            next[j] ^= poly[j];
            next[j + 1] ^= g.mul(poly[j], factor);
        }
        poly = std::move(next);
    }

    std::vector<uint8_t> res(static_cast<size_t>(ecLen), 0);
    for (size_t i = 0; i < len; ++i) {
        const uint8_t factor = data[i] ^ res[0];
        for (int j = 0; j < ecLen - 1; ++j) {
            res[static_cast<size_t>(j)] = res[static_cast<size_t>(j + 1)];
        }
        res[static_cast<size_t>(ecLen - 1)] = 0;
        if (factor != 0) {
            for (int j = 0; j < ecLen; ++j) {
                res[static_cast<size_t>(j)] ^= g.mul(poly[static_cast<size_t>(j + 1)], factor);
            }
        }
    }
    return res;
}

} // namespace detail

// Generador nativo 100% offline ISO/IEC 18004 (Modo Byte UTF-8, Versiones 1..10, ECC Nivel M)
inline QrMatrix encodeQrMatrix(const QString &rawText)
{
    QrMatrix out;
    const QString text = rawText.trimmed();
    if (text.isEmpty()) return out;
    const QByteArray bytes = text.toUtf8();

    int ver = -1;
    for (int v = 1; v <= 10; ++v) {
        const auto *spec = detail::qrVerSpecM(v);
        const int totalDataCw = spec->g1Blocks * spec->g1Data + spec->g2Blocks * spec->g2Data;
        const int countBits = (v <= 9) ? 8 : 16;
        const int maxBytes = (totalDataCw * 8 - 4 - countBits) / 8;
        if (bytes.size() <= maxBytes) {
            ver = v;
            break;
        }
    }
    if (ver < 0) return out;

    const auto *spec = detail::qrVerSpecM(ver);
    const int totalDataCw = spec->g1Blocks * spec->g1Data + spec->g2Blocks * spec->g2Data;

    std::vector<uint8_t> bits;
    bits.reserve(static_cast<size_t>(totalDataCw * 8));
    auto pushBits = [&](int val, int len) {
        for (int i = len - 1; i >= 0; --i) {
            bits.push_back(static_cast<uint8_t>((val >> i) & 1));
        }
    };
    pushBits(0b0100, 4);
    pushBits(bytes.size(), ver <= 9 ? 8 : 16);
    for (char ch : bytes) {
        pushBits(static_cast<unsigned char>(ch), 8);
    }
    const int maxBits = totalDataCw * 8;
    const int termLen = std::min(4, maxBits - static_cast<int>(bits.size()));
    for (int i = 0; i < termLen; ++i) bits.push_back(0);
    while (bits.size() % 8 != 0) bits.push_back(0);

    std::vector<uint8_t> dataCw;
    dataCw.reserve(static_cast<size_t>(totalDataCw));
    for (size_t i = 0; i < bits.size(); i += 8) {
        uint8_t b = 0;
        for (size_t k = 0; k < 8; ++k) b = static_cast<uint8_t>((b << 1) | bits[i + k]);
        dataCw.push_back(b);
    }
    int padToggle = 0;
    while (static_cast<int>(dataCw.size()) < totalDataCw) {
        dataCw.push_back(padToggle ? 0x11 : 0xEC);
        padToggle ^= 1;
    }

    std::vector<std::vector<uint8_t>> dataBlocks;
    std::vector<std::vector<uint8_t>> ecBlocks;
    size_t offset = 0;
    for (int b = 0; b < spec->g1Blocks; ++b) {
        std::vector<uint8_t> blk(dataCw.begin() + static_cast<ptrdiff_t>(offset),
                                 dataCw.begin() + static_cast<ptrdiff_t>(offset + spec->g1Data));
        offset += static_cast<size_t>(spec->g1Data);
        ecBlocks.push_back(detail::rsComputeEcc(blk.data(), blk.size(), spec->ecPerBlock));
        dataBlocks.push_back(std::move(blk));
    }
    for (int b = 0; b < spec->g2Blocks; ++b) {
        std::vector<uint8_t> blk(dataCw.begin() + static_cast<ptrdiff_t>(offset),
                                 dataCw.begin() + static_cast<ptrdiff_t>(offset + spec->g2Data));
        offset += static_cast<size_t>(spec->g2Data);
        ecBlocks.push_back(detail::rsComputeEcc(blk.data(), blk.size(), spec->ecPerBlock));
        dataBlocks.push_back(std::move(blk));
    }

    std::vector<uint8_t> codewords;
    const int maxBlockLen = std::max(spec->g1Data, spec->g2Data);
    for (int i = 0; i < maxBlockLen; ++i) {
        for (const auto &blk : dataBlocks) {
            if (i < static_cast<int>(blk.size())) codewords.push_back(blk[static_cast<size_t>(i)]);
        }
    }
    for (int i = 0; i < spec->ecPerBlock; ++i) {
        for (const auto &eb : ecBlocks) {
            codewords.push_back(eb[static_cast<size_t>(i)]);
        }
    }

    const int size = ver * 4 + 17;
    std::vector<uint8_t> grid(static_cast<size_t>(size * size), 0);
    std::vector<uint8_t> isFunc(static_cast<size_t>(size * size), 0);
    auto idx = [size](int r, int c) -> size_t { return static_cast<size_t>(r * size + c); };
    auto setMod = [&](int r, int c, bool dark) {
        if (r < 0 || r >= size || c < 0 || c >= size) return;
        grid[idx(r, c)] = dark ? 1 : 0;
        isFunc[idx(r, c)] = 1;
    };

    auto drawFinder = [&](int tr, int tc) {
        for (int dr = -1; dr <= 7; ++dr) {
            for (int dc = -1; dc <= 7; ++dc) {
                const int r = tr + dr, c = tc + dc;
                if (r < 0 || r >= size || c < 0 || c >= size) continue;
                const bool inOuter = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6);
                const bool border = (dr == 0 || dr == 6 || dc == 0 || dc == 6);
                const bool core = (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
                setMod(r, c, inOuter && (border || core));
            }
        }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    for (int i = 0; i < spec->alignCount; ++i) {
        for (int j = 0; j < spec->alignCount; ++j) {
            const int ar = spec->align[static_cast<size_t>(i)];
            const int ac = spec->align[static_cast<size_t>(j)];
            if ((ar == 6 && ac == 6) || (ar == 6 && ac == size - 7) || (ar == size - 7 && ac == 6)) continue;
            for (int dr = -2; dr <= 2; ++dr) {
                for (int dc = -2; dc <= 2; ++dc) {
                    setMod(ar + dr, ac + dc, std::max(std::abs(dr), std::abs(dc)) != 1);
                }
            }
        }
    }

    for (int i = 8; i < size - 8; ++i) {
        setMod(6, i, (i % 2) == 0);
        setMod(i, 6, (i % 2) == 0);
    }
    setMod(size - 8, 8, true);

    for (int i = 0; i <= 8; ++i) {
        if (i != 6) {
            setMod(8, i, false);
            setMod(i, 8, false);
        }
    }
    for (int i = 0; i < 8; ++i) setMod(8, size - 1 - i, false);
    for (int i = 0; i < 7; ++i) setMod(size - 1 - i, 8, false);

    if (ver >= 7) {
        static constexpr std::array<uint32_t, 4> kVerBits = {0x07C94u, 0x085BCu, 0x09A99u, 0x0A4D3u};
        const uint32_t vb = kVerBits[static_cast<size_t>(ver - 7)];
        for (int i = 0; i < 18; ++i) {
            const bool bit = ((vb >> i) & 1u) != 0u;
            const int r = i / 3;
            const int c = size - 11 + (i % 3);
            setMod(r, c, bit);
            setMod(c, r, bit);
        }
    }

    size_t bitIdx = 0;
    const size_t totalBits = codewords.size() * 8;
    for (int right = size - 1; right >= 1; right -= 2) {
        if (right == 6) right = 5;
        const bool upward = ((right + 1) & 2) == 0;
        for (int v = 0; v < size; ++v) {
            const int r = upward ? (size - 1 - v) : v;
            for (int j = 0; j < 2; ++j) {
                const int c = right - j;
                if (isFunc[idx(r, c)]) continue;
                uint8_t dark = 0;
                if (bitIdx < totalBits) {
                    dark = static_cast<uint8_t>((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1);
                    ++bitIdx;
                }
                grid[idx(r, c)] = dark;
            }
        }
    }

    static constexpr std::array<uint16_t, 8> kFormatM = {
        0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0
    };
    auto applyMaskBit = [](int m, int r, int c) -> bool {
        switch (m) {
        case 0: return ((r + c) % 2) == 0;
        case 1: return (r % 2) == 0;
        case 2: return (c % 3) == 0;
        case 3: return ((r + c) % 3) == 0;
        case 4: return (((r / 2) + (c / 3)) % 2) == 0;
        case 5: return (((r * c) % 2) + ((r * c) % 3)) == 0;
        case 6: return ((((r * c) % 2) + ((r * c) % 3)) % 2) == 0;
        default: return ((((r + c) % 2) + ((r * c) % 3)) % 2) == 0;
        }
    };

    std::vector<uint8_t> bestMat;
    int bestScore = 1 << 30;
    for (int m = 0; m < 8; ++m) {
        std::vector<uint8_t> cand = grid;
        for (int r = 0; r < size; ++r) {
            for (int c = 0; c < size; ++c) {
                if (!isFunc[idx(r, c)] && applyMaskBit(m, r, c)) {
                    cand[idx(r, c)] ^= 1;
                }
            }
        }
        const uint16_t fb = kFormatM[static_cast<size_t>(m)];
        for (int i = 0; i <= 5; ++i) cand[idx(8, i)] = static_cast<uint8_t>((fb >> (14 - i)) & 1);
        cand[idx(8, 7)] = static_cast<uint8_t>((fb >> 8) & 1);
        cand[idx(8, 8)] = static_cast<uint8_t>((fb >> 7) & 1);
        cand[idx(7, 8)] = static_cast<uint8_t>((fb >> 6) & 1);
        for (int i = 0; i <= 5; ++i) cand[idx(5 - i, 8)] = static_cast<uint8_t>((fb >> (5 - i)) & 1);
        for (int i = 0; i < 8; ++i) cand[idx(8, size - 1 - i)] = static_cast<uint8_t>((fb >> i) & 1);
        for (int i = 0; i < 7; ++i) cand[idx(size - 1 - i, 8)] = static_cast<uint8_t>((fb >> (14 - i)) & 1);

        int pen = 0;
        for (int r = 0; r < size; ++r) {
            int run = 1;
            for (int c = 1; c < size; ++c) {
                if (cand[idx(r, c)] == cand[idx(r, c - 1)]) {
                    ++run;
                    if (run == 5) pen += 3;
                    else if (run > 5) pen += 1;
                } else {
                    run = 1;
                }
            }
        }
        for (int c = 0; c < size; ++c) {
            int run = 1;
            for (int r = 1; r < size; ++r) {
                if (cand[idx(r, c)] == cand[idx(r - 1, c)]) {
                    ++run;
                    if (run == 5) pen += 3;
                    else if (run > 5) pen += 1;
                } else {
                    run = 1;
                }
            }
        }
        for (int r = 0; r < size - 1; ++r) {
            for (int c = 0; c < size - 1; ++c) {
                const uint8_t v = cand[idx(r, c)];
                if (v == cand[idx(r, c + 1)] && v == cand[idx(r + 1, c)] && v == cand[idx(r + 1, c + 1)]) {
                    pen += 3;
                }
            }
        }
        if (pen < bestScore) {
            bestScore = pen;
            bestMat = std::move(cand);
        }
    }

    out.size = size;
    out.modules = std::move(bestMat);
    return out;
}

#ifdef QT_GUI_LIB
// Renderiza un QPixmap nítido (sin desenfoque) con zona silenciosa ISO de 4 módulos
inline QPixmap renderQrPixmap(const QString &text,
                              int targetSizePx = 180,
                              const QColor &fg = QColor(QStringLiteral("#0F172A")),
                              const QColor &bg = Qt::white,
                              int quietModules = 4)
{
    const QrMatrix qr = encodeQrMatrix(text);
    if (qr.size <= 0) return {};

    const int dim = qr.size + quietModules * 2;
    const int scale = std::max(2, (targetSizePx * 2) / dim);
    const int imgPx = dim * scale;

    QPixmap pm(imgPx, imgPx);
    pm.fill(bg);
    QPainter p(&pm);
    p.setPen(Qt::NoPen);
    p.setBrush(fg);
    for (int r = 0; r < qr.size; ++r) {
        for (int c = 0; c < qr.size; ++c) {
            if (qr.at(r, c)) {
                p.drawRect((c + quietModules) * scale, (r + quietModules) * scale, scale, scale);
            }
        }
    }
    p.end();

    QPixmap scaled = pm.scaled(targetSizePx * 2, targetSizePx * 2, Qt::KeepAspectRatio, Qt::FastTransformation);
    scaled.setDevicePixelRatio(2.0);
    return scaled;
}
#endif

} // namespace jvera::core
