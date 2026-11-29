import { Pagination } from "antd";
import type { TablePaginationConfig } from "antd";

export const PAGE_SIZE = 20;

export const clientPagination: TablePaginationConfig = {
  pageSize: PAGE_SIZE,
  showSizeChanger: false,
  hideOnSinglePage: true,
};

export function ListPager(props: { page: number; total: number; disabled?: boolean; onChange: (page: number) => void }) {
  if (props.total <= PAGE_SIZE) {
    return null;
  }
  return (
    <div className="list-pager">
      <Pagination current={props.page} pageSize={PAGE_SIZE} total={props.total} showSizeChanger={false} disabled={props.disabled} onChange={props.onChange} />
    </div>
  );
}
