// UPLIFT OS 10 · widget grid
// 150pt square cells with 12pt gaps, centred. S is one cell, M two wide, L two by two.
// Tiles pack densely, so a small tile moves up to fill a gap. On iPhone, Home and the gallery
// both use two equal columns.

import SwiftUI

struct TileSpanKey: LayoutValueKey {
    static let defaultValue: TileSize = .s
}

extension View {
    func tileSpan(_ size: TileSize) -> some View {
        layoutValue(key: TileSpanKey.self, value: size)
    }
}

struct TileLayout: Layout {
    var cell: CGFloat = 150
    var gap: CGFloat = 12
    var maxWidth: CGFloat = 960
    /// When set, the grid uses this many equal columns that fill the width (iPhone).
    var stretchColumns: Int? = nil

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = resolvedWidth(proposal)
        let metrics = self.metrics(for: width)
        let spans = subviews.map { $0[TileSpanKey.self] }
        let packed = pack(spans, columns: metrics.columns)
        let rows = CGFloat(packed.rowCount)
        let height = packed.rowCount == 0 ? 0 : rows * metrics.cell + (rows - 1) * gap
        return CGSize(width: width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let metrics = self.metrics(for: bounds.width)
        let columns = metrics.columns
        let cellSize = metrics.cell
        let spans = subviews.map { $0[TileSpanKey.self] }
        let packed = pack(spans, columns: columns)
        let gridWidth = CGFloat(columns) * cellSize + CGFloat(columns - 1) * gap
        let originX = bounds.minX + max(0, (bounds.width - gridWidth) / 2)

        for index in subviews.indices {
            let origin = packed.origins[index]
            let span = spans[index]
            let spanColumns = min(span.columns, columns)
            let width = CGFloat(spanColumns) * cellSize + CGFloat(spanColumns - 1) * gap
            let height = CGFloat(span.rows) * cellSize + CGFloat(span.rows - 1) * gap
            let point = CGPoint(
                x: originX + CGFloat(origin.column) * (cellSize + gap),
                y: bounds.minY + CGFloat(origin.row) * (cellSize + gap)
            )
            subviews[index].place(at: point, anchor: .topLeading, proposal: ProposedViewSize(width: width, height: height))
        }
    }

    // MARK: Helpers

    private func resolvedWidth(_ proposal: ProposedViewSize) -> CGFloat {
        if let width = proposal.width, width.isFinite, width > 0 { return width }
        return maxWidth
    }

    private func metrics(for width: CGFloat) -> (columns: Int, cell: CGFloat) {
        if let count = stretchColumns, count > 0 {
            let cellSize = max(80, (width - gap * CGFloat(count - 1)) / CGFloat(count))
            return (count, cellSize)
        }
        let usable = min(width, maxWidth)
        let count = max(1, Int(((usable + gap) / (cell + gap)).rounded(.down)))
        return (count, cell)
    }

    private struct Packed {
        var origins: [(column: Int, row: Int)] = []
        var rowCount = 0
    }

    /// Dense packing: each tile takes the first free spot, scanning rows from the top.
    private func pack(_ spans: [TileSize], columns: Int) -> Packed {
        var grid: [[Bool]] = []
        var result = Packed()

        func isFree(row: Int, column: Int, width: Int, height: Int) -> Bool {
            for r in row..<(row + height) where r < grid.count {
                for c in column..<(column + width) where grid[r][c] {
                    return false
                }
            }
            return true
        }

        for span in spans {
            let width = min(span.columns, columns)
            let height = span.rows
            var row = 0
            var placed = false
            while !placed {
                for column in 0...(columns - width) where isFree(row: row, column: column, width: width, height: height) {
                    while grid.count < row + height {
                        grid.append(Array(repeating: false, count: columns))
                    }
                    for r in row..<(row + height) {
                        for c in column..<(column + width) {
                            grid[r][c] = true
                        }
                    }
                    result.origins.append((column: column, row: row))
                    placed = true
                    break
                }
                row += 1
            }
        }
        result.rowCount = grid.count
        return result
    }
}
