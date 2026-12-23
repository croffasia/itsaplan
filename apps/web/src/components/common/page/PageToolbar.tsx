import { Children, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Separator } from '@/components/ui/separator';
import SearchInput from '@/components/common/SearchInput';

// The controls of a page in its header. The slots, in order: `search`, the menus and the secondary
// buttons (`children`), then behind a divider `more`, a menu or icons of rarer actions, and
// `create`, the plus. Where they do not fit beside the title, `more` and `create` stay there and
// the rest goes on a line below. `hidden` keeps its place while it is unknown whether there is
// anything to list.
export default function PageToolbar({
  search,
  children,
  more,
  create,
  hidden,
}: {
  search?: { value: string; onChange: (value: string) => void; placeholder: string } | false;
  children?: ReactNode;
  more?: ReactNode;
  create?: ReactNode;
  hidden?: boolean;
}) {
  const controls = !!search || Children.toArray(children).length > 0;
  return (
    <>
      {controls && (
        <div
          className={cn(
            'order-1 flex basis-full flex-wrap items-center gap-1',
            search ? 'xl:order-none xl:basis-auto' : 'sm:order-none sm:basis-auto',
            hidden && 'invisible',
          )}
        >
          {search && (
            <SearchInput {...search} className="me-1 min-w-40 flex-1 xl:w-60 xl:flex-none" />
          )}
          {children}
        </div>
      )}
      {(more || create) && (
        <div className={cn('flex items-center gap-1', hidden && 'invisible')}>
          {controls && (
            <Separator
              orientation="vertical"
              className={cn(
                'me-2 hidden data-[orientation=vertical]:h-5',
                search ? 'xl:block' : 'sm:block',
              )}
            />
          )}
          {more}
          {create}
        </div>
      )}
    </>
  );
}
