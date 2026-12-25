import { Box2, Vector2 } from '../shared';
import type { LayoutInfo, LayoutPosition, AutoLayoutConfig } from '../shared';

type LayoutInfoItem = {
  id: string;
}

type LayoutInfoParent = {
  property: {
    layoutInfos: Record<string, LayoutInfo>;
  };
}

/**
 * Layout element information
 */
export type LayoutItem = {
  /** Unique identifier. */
  id: string;
  /** Element bounding box. */
  box: Box2;
  /** Line index. */
  row?: number;
  /** Column index. */
  column?: number;
}

/**
 * Layout result item
 */
export type LayoutResultItem = {
  /** Unique identifier. */
  id: string;
  /** Position. */
  position: [number, number];
  /** Line index. */
  row: number;
  /** Column index. */
  column: number;
}

/**
 * Automate layout configuration
 */
export type AutoLayoutOptions = {
  /** Set the padding. */
  padding?: number;
  /** Element spacing. */
  gap?: number;
  /** Configuration object. */
  config?: AutoLayoutConfig;
}

/**
 * Automate the layout result
 */
export type AutoLayoutResult = {
  /** The arranged list of elements. */
  items: LayoutResultItem[];
  /** Size. */
  size: [number, number];
}

/**
 * Global adaptive layout for elements
 */
export type LayoutElement = {
  /** Unique identifier. */
  id: string;
  /** Element bounding box. */
  box: Box2;
}

/**
 * Global adaptive layout result
 */
export type GlobalAutoLayoutResult = {
  /** The arranged list of elements. */
  items: { id: string; position: [number, number] }[];
  /** The bounding box of all elements combined. */
  boundingBox: Box2;
}

/**
 * Global adaptive layout configuration
 */
export type GlobalAutoLayoutOptions = {
  /**
   * Element spacing (default 10)
   */
  gap?: number;
  /**
   * Set the aspect ratio to 1:1 for a square aspect ratio by default.
   */
  targetAspectRatio?: number;
  /**
   * Arrange the pattern.
   * - 'adaptive': Based on the element's bounding box to adaptively arrange (MaxRects algorithm, more compact)
   * - 'ordered': Based on the order of elements, a row and column arrangement (maintains the input order, fluid layout, row priority).
   */
  mode?: GlobalLayoutMode;
}

/**
 * Global adaptive layout mode
 */
export enum GlobalLayoutMode {
  ADAPTIVE = 'adaptive',
  ORDERED = 'ordered',
}

type PlacedRect = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

type FreeRect = {
  x: number;
  y: number;
  width: number;
  height: number;
}

type ColumnItem = {
  element: LayoutElement;
  width: number;
  y: number;
}

type ColumnInfo = {
  x: number;
  filledHeight: number;
  maxWidth: number;
  items: ColumnItem[];
}

type LayoutStrategyResult = {
  items: { id: string; position: [number, number] }[];
  boundingBox: Box2;
  score: number;
}

type ItemWithSize = LayoutItem & {
  width: number;
  height: number;
}

/**
 * Group elements by row.
 * @param items Element list
 * @returns Group by line number using a Map.
 */
function groupItemsByRow<T extends { row?: number }> (items: T[]): Map<number, T[]> {
  const groups = new Map<number, T[]>();

  for (const item of items) {
    const row = item.row ?? 0;
    const group = groups.get(row);

    if (group) {
      group.push(item);
    } else {
      groups.set(row, [item]);
    }
  }

  return groups;
}

/**
 * Map elements to a list with dimensions.
 * @param items Element list
 * @returns List of elements with dimensions
 */
function mapItemsWithSize (items: LayoutItem[]): ItemWithSize[] {
  return items.map(item => {
    const size = item.box.getSize();

    return {
      ...item,
      width: size.x,
      height: size.y,
    };
  });
}

/**
 * Select between a mixed layout and a Shelf layout based on whether the elements carry row and column information, and return the center point coordinates uniformly.
 * @param items Element information list (including ID, Box2, optional row/column)
 * @param options optional configuration (padding, gap)
 * @returns Position information and overall size of each element
 */
export function autoLayout (
  items: LayoutItem[],
  options: AutoLayoutOptions = {},
): AutoLayoutResult {
  if (items.length === 0) {
    const padding = options.padding ?? 20;

    return { items: [], size: [padding * 2, padding * 2] };
  }

  const padding = options.padding ?? 20;
  const gap = options.gap ?? 5;

  const itemsWithSize = mapItemsWithSize(items);

  const hasAnyLayoutInfo = itemsWithSize.some(item => item.row !== undefined);

  let layoutResult: { items: { id: string; x: number; y: number; row: number; column: number }[]; size: [number, number] };

  if (hasAnyLayoutInfo) {
    layoutResult = calculateMixedLayout(itemsWithSize, padding, gap);
  } else {
    layoutResult = calculateShelfLayout(itemsWithSize, padding, gap, options.config);
  }

  const result: LayoutResultItem[] = layoutResult.items.map(item => {
    return {
      id: item.id,
      position: [item.x, item.y] as [number, number],
      row: item.row,
      column: item.column,
    };
  });

  return {
    items: result,
    size: layoutResult.size,
  };
}

/**
 * Use the Shelf algorithm to compute the dimensions of the elements relative to the overall size.
 * @param items Element list (with optional `row` parameter)
 * @param padding Margin
 * @param gap Element spacing
 * @param config Automatic layout configuration (optional)
 * @returns Calculate the position, row number, and overall size.
 */
function calculateShelfLayout (
  items: LayoutItem[],
  padding: number,
  gap: number,
  config?: AutoLayoutConfig,
): { items: { id: string; x: number; y: number; row: number; column: number }[]; size: [number, number] } {
  if (items.length === 0) {
    return { items: [], size: [padding * 2, padding * 2] };
  }

  // 1. Elements with unspecified row are placed in the 0th row, and the shelf is processed in order by row number.
  const rowGroups = groupItemsByRow(items);
  const sortedRows = Array.from(rowGroups.keys()).sort((a, b) => a - b);

  const placedItems: { id: string; x: number; y: number; row: number; column: number }[] = [];
  let currentY = padding;
  let maxX = padding;

  // 2. Place the center point row by row; maxRowWidth triggers a layer change, and maxRowCount limits the number of layers.
  for (const row of sortedRows) {
    const rowItems = rowGroups.get(row);

    if (!rowItems) {
      continue;
    }

    let currentX = padding;
    let currentShelfHeight = 0;
    let column = 0;
    let currentRowCount = 1;

    for (const item of rowItems) {
      const { x: width, y: height } = item.box.getSize();

      const wouldExceedMaxWidth = config?.maxRowWidth !== undefined &&
        currentX + width + padding > config.maxRowWidth;

      let needNewShelf = wouldExceedMaxWidth && currentX > padding;

      if (needNewShelf && config?.maxRowCount !== undefined) {
        if (currentRowCount >= config.maxRowCount) {
          needNewShelf = false;
        }
      }

      if (needNewShelf) {
        currentY += currentShelfHeight + gap;
        currentX = padding;
        currentShelfHeight = height;
        column = 0;
        currentRowCount++;
      } else {
        currentShelfHeight = Math.max(currentShelfHeight, height);
      }

      placedItems.push({
        id: item.id,
        x: currentX + width / 2,
        y: currentY + height / 2,
        row,
        column,
      });

      maxX = Math.max(maxX, currentX + width + padding);

      currentX += width + gap;
      column++;
    }

    if (rowItems.length > 0) {
      currentY += currentShelfHeight + gap;
    }
  }

  // 3. Remove trailing padding and ensure that padding covers at least one dimension on both sides.
  const maxY = Math.max(currentY - gap + padding, padding * 2);

  return {
    items: placedItems,
    size: [Math.max(maxX, padding * 2), maxY],
  };
}

/**
 * Mixed layout algorithm
 * Rows and columns of elements are arranged at specified positions.
 * The code automatically fills in empty positions in rows or columns.
 *
 * @param items Element list (including width, height, and optional row and column information)
 * @param padding Margin
 * @param gap Element spacing
 * @returns Calculate the position, row number, and overall size.
 */
function calculateMixedLayout (
  items: LayoutItem[],
  padding: number,
  gap: number,
): { items: { id: string; x: number; y: number; row: number; column: number }[]; size: [number, number] } {
  if (items.length === 0) {
    return { items: [], size: [padding * 2, padding * 2] };
  }

  const rowGroups = groupItemsByRow(items);
  const sortedRows = Array.from(rowGroups.keys()).sort((a, b) => a - b);

  const placedItems: { id: string; x: number; y: number; row: number; column: number }[] = [];
  let currentY = padding;
  let maxX = padding;

  for (const row of sortedRows) {
    const rowItems = rowGroups.get(row);

    if (!rowItems) {
      continue;
    }

    const withColumn = rowItems.filter(i => i.column !== undefined);
    const withoutColumn = rowItems.filter(i => i.column === undefined);

    const rowHeight = Math.max(...rowItems.map(i => i.box.getSize().y), 0);

    const columnAssignments = new Map<number, LayoutItem>();
    const columnWidths = new Map<number, number>();

    // 1. Prioritize explicit column numbers; defer to the first empty column in case of conflicts.
    const sortedWithColumn = [...withColumn].sort((a, b) => (a.column ?? 0) - (b.column ?? 0));

    for (const item of sortedWithColumn) {
      let targetColumn = item.column ?? 0;

      while (columnAssignments.has(targetColumn)) {
        targetColumn++;
      }
      columnAssignments.set(targetColumn, item);
      columnWidths.set(targetColumn, item.box.getSize().x);
    }

    // 2. Fill in the remaining empty columns with elements from the input order, without specifying column numbers.
    let nextColumn = 0;

    for (const item of withoutColumn) {
      while (columnAssignments.has(nextColumn)) {
        nextColumn++;
      }
      columnAssignments.set(nextColumn, item);
      columnWidths.set(nextColumn, item.box.getSize().x);
      nextColumn++;
    }

    // 3. Sum the actual column widths by column index, compute the center point for each element, and advance to the next row.
    const allColumns = Array.from(columnAssignments.keys()).sort((a, b) => a - b);
    let currentX = padding;

    for (const column of allColumns) {
      const item = columnAssignments.get(column);
      const width = columnWidths.get(column);

      if (!item || width === undefined) {
        continue;
      }

      placedItems.push({
        id: item.id,
        x: currentX + width / 2,
        y: currentY + item.box.getSize().y / 2,
        row,
        column,
      });

      maxX = Math.max(maxX, currentX + width + padding);
      currentX += width + gap;
    }

    currentY += rowHeight + gap;
  }

  const maxY = Math.max(currentY - gap + padding, padding * 2);

  return {
    items: placedItems,
    size: [Math.max(maxX, padding * 2), maxY],
  };
}

/**
 * @internal
 * Calculate the displacement from an element to a target position.
 * @param currentPosition Current position [x, y]
 * @param targetPosition Target position [x, y]
 * @returns The displacement vector [dx, dy].
 */
export function calculateDisplacement (
  currentPosition: [number, number],
  targetPosition: [number, number],
): [number, number] {
  return [
    targetPosition[0] - currentPosition[0],
    targetPosition[1] - currentPosition[1],
  ];
}

/**
 * @internal
 * Calculate the displacement information for the autoLayout result.
 * @param items Element list (including current position)
 * @param layoutResult The return value of autoLayout.
 * @returns Each element's shift information.
 */
export function calculateLayoutDisplacements (
  items: {
    id: string;
    currentPosition: [number, number];
  }[],
  layoutResult: AutoLayoutResult,
): {
  id: string;
  displacement: [number, number];
  targetPosition: [number, number];
}[] {
  return layoutResult.items.map(layoutItem => {
    const currentItem = items.find(i => i.id === layoutItem.id);
    const currentPosition = currentItem?.currentPosition ?? [0, 0];

    return {
      id: layoutItem.id,
      displacement: calculateDisplacement(currentPosition, layoutItem.position),
      targetPosition: layoutItem.position,
    };
  });
}

/**
 * @internal
 * Update the layoutInfo of an element.
 * @param item Update the element.
 * @param parent Parent canvas
 * @param layoutPosition Set the new layout position.
 * @returns No return value; update the layout information of the parent element directly.
 */
export function updateItemLayoutInfo (
  item: LayoutInfoItem,
  parent: LayoutInfoParent,
  layoutPosition: LayoutPosition,
): void {
  const layoutInfos = { ...parent.property.layoutInfos };

  const currentInfo = layoutInfos[item.id];

  layoutInfos[item.id] = {
    ...currentInfo,
    row: layoutPosition.row,
    column: layoutPosition.column,
  };
  parent.property.layoutInfos = layoutInfos;
}

/**
 * Analyze the element characteristics to determine which arrangement is more suitable.
 * @param elements Element list
 * @returns aspectRatioHint is a preference for the aspect ratio (>1 favors horizontal, <1 favors vertical).
 */
function analyzeElements (elements: LayoutElement[]): number {
  if (elements.length === 0) {
    return 1;
  }

  let totalWidth = 0;
  let totalHeight = 0;
  let tallCount = 0;
  let wideCount = 0;

  for (const el of elements) {
    const size = el.box.getSize();

    totalWidth += size.x;
    totalHeight += size.y;

    // 0.8 and 1.2 leave a neutral near-square range so minor aspect-ratio differences do not change strategy selection.
    const aspectRatio = size.x / size.y;

    if (aspectRatio < 0.8) {
      tallCount++;
    } else if (aspectRatio > 1.2) {
      wideCount++;
    }
  }

  const avgAspectRatio = totalWidth / totalHeight;

  // The high-pitched elements are aligned to the horizontal container, while the flat elements are aligned to the vertical container.
  if (tallCount > wideCount) {
    return Math.max(avgAspectRatio, 1.5);
  } else if (wideCount > tallCount) {
    return Math.min(avgAspectRatio, 0.67);
  }

  return avgAspectRatio;
}

/**
 * Summarize the area occupied by elements with gaps and the maximum dimension of a single element.
 * @param elements Elements to be counted
 * @param gap Account for the gap between each item's width and height.
 */
function calculateElementsStats (elements: LayoutElement[], gap: number) {
  let totalArea = 0;
  let maxWidth = 0;
  let maxHeight = 0;

  for (const el of elements) {
    const size = el.box.getSize();
    const w = size.x + gap;
    const h = size.y + gap;

    totalArea += w * h;
    maxWidth = Math.max(maxWidth, w);
    maxHeight = Math.max(maxHeight, h);
  }

  return { totalArea, maxWidth, maxHeight };
}

/**
 * Estimate container dimensions based on the element's area and target aspect ratio, ensuring that the container can accommodate the largest single item.
 * @param items Layout elements to be positioned
 * @param gap Element spacing
 * @param targetAspectRatio Target aspect ratio, default 1
 */
function calculateTargetSize (
  items: LayoutElement[],
  gap: number,
  targetAspectRatio = 1,
): { targetWidth: number; targetHeight: number } {
  if (items.length === 0) {
    return { targetWidth: 0, targetHeight: 0 };
  }

  const { totalArea, maxWidth, maxHeight } = calculateElementsStats(items, gap);

  const adjustedArea = totalArea - gap * gap * items.length;

  // Ensure that the target aspect ratio and the total area are occupied.
  const targetWidth = Math.sqrt(adjustedArea * targetAspectRatio);
  const targetHeight = Math.sqrt(adjustedArea / targetAspectRatio);

  return {
    targetWidth: Math.max(targetWidth, maxWidth),
    targetHeight: Math.max(targetHeight, maxHeight),
  };
}

/**
 * Vertical stacking strategy (column priority)
 * Elements stack vertically, and new columns are created for overflow.
 * @param elements Layout elements to be positioned
 * @param gap Element spacing
 * @param targetAspectRatio Estimate the aspect ratio of the target column height by default at 1.
 */
function calculateColumnLayout (
  elements: LayoutElement[],
  gap: number,
  targetAspectRatio = 1,
): LayoutStrategyResult {
  // 1. Estimate the column height based on the target aspect ratio and establish a stable placement order in descending height.
  const { targetHeight } = calculateTargetSize(elements, gap, targetAspectRatio);
  const sortedElements = [...elements].sort((a, b) => {
    return b.box.getSize().y - a.box.getSize().y;
  });

  const columns: ColumnInfo[] = [];
  const positions = new Map<string, [number, number]>();

  // 2. Prefer an existing column with space; otherwise create one to the right.
  for (const element of sortedElements) {
    const size = element.box.getSize();
    const elementHeight = size.y + gap;
    const elementWidth = size.x;

    let placed = false;

    for (const col of columns) {
      if (col.filledHeight + elementHeight <= targetHeight + gap) {
        col.items.push({ element, width: elementWidth, y: col.filledHeight + size.y / 2 });
        col.filledHeight += elementHeight;
        col.maxWidth = Math.max(col.maxWidth, elementWidth);
        placed = true;

        break;
      }
    }

    if (!placed) {
      columns.push({
        x: 0,
        filledHeight: elementHeight,
        maxWidth: elementWidth,
        items: [{ element, width: elementWidth, y: size.y / 2 }],
      });
    }
  }

  // 3. Column widths may increase after the next column is created, so compute the maximum width for each column first, then compute the column x.
  //    Otherwise later columns retain the old column width and are overlapped horizontally by wider items added later to the same column.
  let nextX = 0;
  let maxY = 0;

  for (const col of columns) {
    col.x = nextX;
    for (const item of col.items) {
      positions.set(item.element.id, [col.x + item.width / 2, item.y]);
    }
    nextX += col.maxWidth + gap;
    maxY = Math.max(maxY, col.filledHeight);
  }
  const maxX = Math.max(0, nextX - (columns.length > 0 ? gap : 0));

  if (columns.length > 0) {
    maxY -= gap;
  }

  const boundingBox = new Box2(
    new Vector2(0, 0),
    new Vector2(maxX, Math.max(0, maxY)),
  );

  const score = calculateLayoutScore(boundingBox);
  const resultItems = sortedElements.flatMap(element => {
    const position = positions.get(element.id);

    return position ? [{ id: element.id, position }] : [];
  });

  return { items: resultItems, boundingBox, score };
}

/**
 * Check if the outer rectangle completely contains the inner rectangle, considering overlapping boundaries as a complete containment.
 * @param outer outer rectangle
 * @param inner Inner rectangle
 */
function rectContains (outer: FreeRect, inner: FreeRect): boolean {
  return inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height;
}

/**
 * Check whether rectangle interiors intersect; touching boundaries alone do not count.
 * @param a The first rectangle.
 * @param b The second rectangle.
 */
function rectIntersects (a: FreeRect, b: FreeRect): boolean {
  return a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y;
}

/**
 * Calculate the layout strategy score based on the proximity to a square and the finite area reward.
 * @param boundingBox Wrap content in a layout container.
 */
function calculateLayoutScore (boundingBox: Box2): number {
  const size = boundingBox.getSize();
  const aspect = size.x / Math.max(size.y, 1);

  return -Math.abs(aspect - 1) * 100 + Math.min(size.x * size.y, 10000);
}

/**
 * Split the free rectangle to get the part that does not overlap with the placed rectangle.
 * Use the standard MaxRects segmentation strategy: four-way split.
 * @param freeRect Splitting idle rectangles
 * @param placed The rectangle is already occupied.
 */
function splitFreeRect (freeRect: FreeRect, placed: FreeRect): FreeRect[] {
  const result: FreeRect[] = [];

  if (!rectIntersects(freeRect, placed)) {
    return [freeRect];
  }

  if (placed.y > freeRect.y) {
    result.push({
      x: freeRect.x,
      y: freeRect.y,
      width: freeRect.width,
      height: placed.y - freeRect.y,
    });
  }

  const placedBottom = placed.y + placed.height;
  const freeBottom = freeRect.y + freeRect.height;

  if (placedBottom < freeBottom) {
    result.push({
      x: freeRect.x,
      y: placedBottom,
      width: freeRect.width,
      height: freeBottom - placedBottom,
    });
  }

  if (placed.x > freeRect.x) {
    result.push({
      x: freeRect.x,
      y: freeRect.y,
      width: placed.x - freeRect.x,
      height: freeRect.height,
    });
  }

  const placedRight = placed.x + placed.width;
  const freeRight = freeRect.x + freeRect.width;

  if (placedRight < freeRight) {
    result.push({
      x: placedRight,
      y: freeRect.y,
      width: freeRight - placedRight,
      height: freeRect.height,
    });
  }

  return result;
}

/**
 * Filter out redundant rectangles that are contained within other rectangles.
 * Optimization: sort by area first; larger rectangles may contain smaller ones, never the reverse.
 * @param rects Remove duplicates from the available rectangles.
 */
function pruneFreeRects (rects: FreeRect[]): FreeRect[] {
  if (rects.length <= 1) {
    return rects;
  }

  const sortedRects = [...rects].sort((a, b) =>
    (b.width * b.height) - (a.width * a.height),
  );

  const result: FreeRect[] = [];

  for (let i = 0; i < sortedRects.length; i++) {
    const rect = sortedRects[i];

    if (rect == null) {
      continue;
    }

    let contained = false;

    for (let j = 0; j < i; j++) {
      const largerRect = sortedRects[j];

      if (largerRect != null && rectContains(largerRect, rect)) {
        contained = true;

        break;
      }
    }

    if (!contained) {
      result.push(rect);
    }
  }

  return result;
}

/**
 * Find the optimal placement position from an empty list of rectangles.
 * Use the Bottom-Left strategy: prioritize by y-coordinate, then by x-coordinate.
 * @param freeRects Candidate for a vacant rectangle
 * @param width Padding with gaps
 * @param height Occupied height with gaps
 */
function findBestPlacement (
  freeRects: FreeRect[],
  width: number,
  height: number,
): { rect: FreeRect; x: number; y: number } | null {
  let best: { rect: FreeRect; x: number; y: number; score: number } | null = null;

  for (const rect of freeRects) {
    if (rect.width >= width && rect.height >= height) {
      const score = rect.y * 10000 + rect.x;

      if (!best || score < best.score) {
        best = { rect, x: rect.x, y: rect.y, score };
      }
    }
  }

  return best ? { rect: best.rect, x: best.x, y: best.y } : null;
}

/**
 * Use Bottom-Left MaxRects to pack elements, scoring them based on the content bounding box.
 * Occupied rectangles include gap; remove the outermost gap from final bounds. Target aspect ratio currently only preserves strategy-interface consistency.
 * @param elements Layout elements to be positioned
 * @param gap Element spacing
 * @param targetAspectRatio The target aspect ratio is not used directly by the current algorithm.
 */
function calculateMaxRectsLayout (
  elements: LayoutElement[],
  gap: number,
  targetAspectRatio = 1,
): LayoutStrategyResult {
  if (elements.length === 0) {
    return {
      items: [],
      boundingBox: new Box2(new Vector2(0, 0), new Vector2(0, 0)),
      score: 0,
    };
  }

  // 1. Sort the foundation by area in descending order, ensuring stability. Then, establish an initial, empty rectangle large enough to accommodate all elements.
  void targetAspectRatio;
  const sortedElements = [...elements].sort((a, b) => {
    const sizeA = a.box.getSize();
    const sizeB = b.box.getSize();

    return sizeB.x * sizeB.y - sizeA.x * sizeA.y;
  });

  let totalWidth = 0;
  let totalHeight = 0;
  const { maxWidth: maxElementWidth, maxHeight: maxElementHeight } = calculateElementsStats(sortedElements, 0);

  for (const el of sortedElements) {
    const size = el.box.getSize();

    totalWidth += size.x;
    totalHeight += size.y;
  }

  const gridSize = Math.ceil(Math.sqrt(sortedElements.length));
  const initialWidth = Math.max(totalWidth, maxElementWidth * gridSize);
  const initialHeight = Math.max(totalHeight, maxElementHeight * gridSize);

  let freeRects: FreeRect[] = [{
    x: 0,
    y: 0,
    width: initialWidth * 2,
    height: initialHeight * 2,
  }];

  const placedItems: PlacedRect[] = [];
  const resultItems: { id: string; position: [number, number] }[] = [];

  // 2. Select the optimal empty space in the bottom-left corner, place the item, split, remove duplicates, and limit the number of candidate vacant rectangles.
  for (const element of sortedElements) {
    const size = element.box.getSize();
    const width = size.x;
    const height = size.y;

    const occupiedWidth = width + gap;
    const occupiedHeight = height + gap;

    const placement = findBestPlacement(freeRects, occupiedWidth, occupiedHeight);

    if (!placement) {
      console.warn(`MaxRects: 无法为元素 ${element.id} 找到放置位置`);
      continue;
    }

    const placedRect: PlacedRect = {
      id: element.id,
      x: placement.x,
      y: placement.y,
      width: occupiedWidth,
      height: occupiedHeight,
    };

    placedItems.push(placedRect);
    resultItems.push({
      id: element.id,
      position: [
        placement.x + width / 2,
        placement.y + height / 2,
      ],
    });

    const newFreeRects: FreeRect[] = [];

    for (const freeRect of freeRects) {
      const splitRects = splitFreeRect(freeRect, placedRect);

      newFreeRects.push(...splitRects);
    }

    freeRects = pruneFreeRects(newFreeRects);

    if (freeRects.length > 100) {
      freeRects.sort((a, b) => (a.y + a.x) - (b.y + b.x));
      freeRects = freeRects.slice(0, 100);
    }
  }

  // 3. Compute the bounding box based on actual content and generate a score for strategy selection.
  let maxX = 0;
  let maxY = 0;

  for (const item of placedItems) {
    maxX = Math.max(maxX, item.x + item.width - gap);
    maxY = Math.max(maxY, item.y + item.height - gap);
  }

  const boundingBox = new Box2(
    new Vector2(0, 0),
    new Vector2(maxX, maxY),
  );

  const score = calculateLayoutScore(boundingBox);

  return { items: resultItems, boundingBox, score };
}

/**
 * Reuse `MaxRects` as a horizontal candidate strategy for adaptive layout.
 * @param elements Layout elements to be positioned
 * @param gap Element spacing
 * @param targetAspectRatio Pass the target aspect ratio to MaxRects.
 */
function calculateRowLayout (
  elements: LayoutElement[],
  gap: number,
  targetAspectRatio = 1,
): LayoutStrategyResult {
  return calculateMaxRectsLayout(elements, gap, targetAspectRatio);
}

/**
 * Execute the stream-based Shelf arrangement in order, estimate the line width to control line breaks, and return the center point coordinates.
 * @param elements Layout elements to be positioned
 * @param gap Element spacing
 * @param targetAspectRatio Estimate the target line width based on the aspect ratio, defaulting to 1.
 */
function calculateOrderedGridLayout (
  elements: LayoutElement[],
  gap: number,
  targetAspectRatio = 1,
): GlobalAutoLayoutResult {
  if (elements.length === 0) {
    return {
      items: [],
      boundingBox: new Box2(new Vector2(0, 0), new Vector2(0, 0)),
    };
  }

  // 1. Estimate the line width based on the total area covered by intervals and the target aspect ratio.
  let totalArea = 0;

  for (const el of elements) {
    const size = el.box.getSize();

    totalArea += (size.x + gap) * (size.y + gap);
  }

  const targetRowWidth = Math.sqrt(totalArea * targetAspectRatio);

  // 2. Fill the current line in order, wrapping to a new line if the expected width is exceeded.
  type Row = {
    elements: { el: LayoutElement; x: number }[];
    height: number;
    y: number;
  }

  const rows: Row[] = [];
  let currentRow: Row = { elements: [], height: 0, y: 0 };
  let currentRowWidth = 0;

  for (const el of elements) {
    const size = el.box.getSize();
    const elementWidth = size.x + gap;
    const elementHeight = size.y;

    const shouldWrap = currentRow.elements.length > 0 &&
      currentRowWidth + elementWidth > targetRowWidth + gap;

    if (shouldWrap) {
      rows.push(currentRow);
      currentRow = { elements: [], height: 0, y: 0 };
      currentRowWidth = 0;
    }

    currentRow.elements.push({ el, x: currentRowWidth });
    currentRow.height = Math.max(currentRow.height, elementHeight);
    currentRowWidth += elementWidth;
  }

  if (currentRow.elements.length > 0) {
    rows.push(currentRow);
  }

  // 3. Calculate the sum of heights for each row, output the center point coordinates and the bounding box that contains the non-terminal intervals.
  let currentY = 0;

  for (const row of rows) {
    row.y = currentY;
    currentY += row.height + gap;
  }

  const resultItems: { id: string; position: [number, number] }[] = [];

  for (const row of rows) {
    for (const item of row.elements) {
      const size = item.el.box.getSize();

      resultItems.push({
        id: item.el.id,
        position: [
          item.x + size.x / 2,
          row.y + size.y / 2,
        ],
      });
    }
  }

  let maxX = 0;
  let maxY = 0;

  for (const row of rows) {
    if (row.elements.length === 0) {
      continue;
    }

    const lastItem = row.elements[row.elements.length - 1];

    if (lastItem == null) {
      continue;
    }

    const lastSize = lastItem.el.box.getSize();
    const rowWidth = lastItem.x + lastSize.x;

    maxX = Math.max(maxX, rowWidth);
    maxY = Math.max(maxY, row.y + row.height);
  }

  const boundingBox = new Box2(
    new Vector2(0, 0),
    new Vector2(maxX, maxY),
  );

  return { items: resultItems, boundingBox };
}

/**
 * Choose the Shelf mode based on the configuration to maintain the input order, or adapt to the Adaptive mode where columns are prioritized over MaxRects candidates.
 *
 * @param elements Element list (including ID and bounding box)
 * @param options Configuration options
 * @returns Position of each element and the overall bounding box
 */
export function globalAutoLayout (
  elements: LayoutElement[],
  options: GlobalAutoLayoutOptions = {},
): GlobalAutoLayoutResult {
  const {
    gap = 10,
    targetAspectRatio = 1,
    mode = 'adaptive',
  } = options;

  if (elements.length === 0) {
    return {
      items: [],
      boundingBox: new Box2(new Vector2(0, 0), new Vector2(0, 0)),
    };
  }

  if (mode === GlobalLayoutMode.ORDERED) {
    return calculateOrderedGridLayout(elements, gap, targetAspectRatio);
  }

  const aspectHint = analyzeElements(elements);

  // When the element is tall, widen the horizontal target. When the element is wide, narrow the horizontal target.
  const adjustedRatio = targetAspectRatio * (aspectHint > 1 ? 1.3 : aspectHint < 1 ? 0.7 : 1);

  const columnResult = calculateColumnLayout(elements, gap, adjustedRatio);
  const rowResult = calculateRowLayout(elements, gap, adjustedRatio);

  const bestResult = columnResult.score >= rowResult.score ? columnResult : rowResult;

  return {
    items: bestResult.items,
    boundingBox: bestResult.boundingBox,
  };
}

/**
 * @internal
 * Adjust the layout information of other elements.
 * When a dragged element moves to a new position, other affected elements need to be adjusted as well.
 * 1. Move elements within the same group: Adjust the column numbers of the elements between the original position and the new position.
 * 2. Move across lines: Shift elements to the left in the source row, and shift elements to the right in the destination row.
 * @param originLayoutInfos Initial layout information
 * @param draggedItemId The ID of the element being dragged.
 * @param fromRow No translation needed. This is the original code.
 * @param fromColumn Original column number
 * @param toRow Target row index
 * @param toColumn Target column number
 * @returns Mapping of adjusted element layout information.
 */
export function adjustOtherElementsLayoutInfo (
  originLayoutInfos: Record<string, LayoutInfo>,
  draggedItemId: string,
  fromRow: number,
  fromColumn: number,
  toRow: number,
  toColumn: number,
): Record<string, LayoutInfo> {
  if (fromRow === toRow && fromColumn === toColumn) {
    return originLayoutInfos;
  }

  const layoutInfos = JSON.parse(JSON.stringify(originLayoutInfos)) as Record<string, LayoutInfo>;

  if (fromRow === toRow) {
    // Moving within one row only compresses or opens the interval between source and destination columns.
    for (const [id, info] of Object.entries(layoutInfos)) {
      if (id === draggedItemId) {
        continue;
      }
      if (info.row !== fromRow) {
        continue;
      }

      if (fromColumn < toColumn) {
        if (info.column > fromColumn && info.column <= toColumn) {
          info.column--;
        }
      } else if (fromColumn > toColumn) {
        if (info.column >= toColumn && info.column < fromColumn) {
          info.column++;
        }
      }
    }
  } else {
    // Move across the line first compressing the tail of the original line, then insert the target line position.
    for (const [id, info] of Object.entries(layoutInfos)) {
      if (id === draggedItemId) {
        continue;
      }
      if (info.row === fromRow && info.column > fromColumn) {
        info.column--;
      }
    }

    const targetRowItems = Object.entries(layoutInfos)
      .filter(([id, info]) => id !== draggedItemId && info.row === toRow && info.column >= toColumn)
      .sort((a, b) => b[1].column - a[1].column);

    for (const [, info] of targetRowItems) {
      info.column++;
    }
  }

  return layoutInfos;
}
