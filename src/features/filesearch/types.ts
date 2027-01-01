/** 本地文件搜索的共享数据类型（主窗口与独立候选弹窗共用） */
export interface FileHit {
  path: string;
  name: string;
  dir: string;
  size: number;
  /** 修改时间（Unix 毫秒） */
  modified: number;
  /** 扩展名（大写）或「文件」 */
  kind: string;
}

export interface FileSearchResponse {
  ready: boolean;
  indexing: boolean;
  total: number;
  truncated: boolean;
  hits: FileHit[];
}
