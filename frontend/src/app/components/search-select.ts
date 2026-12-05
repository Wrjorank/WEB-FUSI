import {
  Component, ElementRef, computed, input, output, signal, viewChild,
  ChangeDetectionStrategy, HostListener,
} from '@angular/core';

export interface Option {
  value: string;
  label: string;
  /** Baris kedua yang lebih redup — arcana, level, atau alasan tidak bisa dipilih. */
  meta?: string | null;
  disabled?: boolean;
}

/**
 * Combobox yang bisa dicari, mode tunggal atau ganda.
 *
 * Daftar persona berisi 203 entri dan skill 389 — `<select>` bawaan memaksa
 * pengguna menggulir sejauh itu. Di sini mengetik langsung menyaring.
 */
@Component({
  selector: 'app-search-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap" [class.wrap--open]="open()">
      @if (multiple() && selected().length) {
        <div class="chips">
          @for (v of selected(); track v) {
            <button type="button" class="chip" (click)="remove(v)"
                    [attr.aria-label]="'Hapus ' + v">
              {{ v }}<span aria-hidden="true">×</span>
            </button>
          }
          @if (selected().length > 1) {
            <button type="button" class="chip chip--clear" (click)="clear()">
              Kosongkan semua
            </button>
          }
        </div>
      }

      <input
        #box
        type="search"
        role="combobox"
        autocomplete="off"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="listId"
        [placeholder]="placeholderText()"
        [value]="query()"
        [disabled]="disabled()"
        (input)="onType($event)"
        (focus)="open.set(true)"
        (keydown)="onKey($event)" />

      @if (open()) {
        <ul class="list" [id]="listId" role="listbox">
          @for (o of visible(); track o.value; let i = $index) {
            @if (letterAt(i); as l) { <li class="letter" role="presentation">{{ l }}</li> }
            <li role="option"
                [attr.aria-selected]="isSelected(o.value)"
                [class.is-active]="i === active()"
                [class.is-picked]="isSelected(o.value)"
                [class.is-disabled]="o.disabled"
                (mousedown)="$event.preventDefault(); choose(o)"
                (mouseenter)="active.set(i)">
              <span class="opt-label">{{ o.label }}</span>
              @if (o.meta) { <span class="opt-meta">{{ o.meta }}</span> }
            </li>
          } @empty {
            <li class="empty">Tidak ada yang cocok dengan “{{ query() }}”.</li>
          }
        </ul>
      }
    </div>
  `,
  styles: [`
    .wrap { position: relative; }

    .chips {
      display: flex; flex-wrap: wrap; gap: 0.35rem; margin-bottom: 0.45rem;
    }

    .chip {
      display: inline-flex; align-items: center; gap: 0.4rem;
      padding: 0.25rem 0.5rem 0.25rem 0.6rem;
      font-size: 0.78rem; color: var(--text);
      background: var(--accent-soft);
      border: 1px solid rgba(77, 144, 254, 0.3);
      border-radius: 999px;
    }
    .chip span { color: var(--text-faint); font-size: 1rem; line-height: 1; }
    .chip:hover { border-color: var(--bad); }
    .chip:hover span { color: var(--bad); }
    .chip--clear { background: transparent; border-style: dashed; color: var(--text-faint); }

    .list {
      position: absolute; z-index: 40; inset-inline: 0; top: calc(100% + 4px);
      max-height: 320px; overflow-y: auto; overflow-x: hidden; list-style: none;
      overscroll-behavior: contain;
      background: var(--surface-solid);
      border: 1px solid var(--border-strong);
      border-radius: var(--r-md);
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.55);
    }

    .list li {
      display: flex; justify-content: space-between; align-items: baseline; gap: 0.75rem;
      padding: 0.45rem 0.7rem; cursor: pointer; font-size: 0.87rem;
      min-width: 0;
    }
    .opt-label { flex: 0 0 auto; }
    /* huruf awal sebagai pemisah, supaya daftar abjad panjang mudah dipindai */
    .list li.letter {
      position: sticky; top: 0; z-index: 1;
      padding: 0.2rem 0.7rem; cursor: default;
      font-size: 0.66rem; font-weight: 700; letter-spacing: 0.1em;
      color: var(--accent); background: var(--surface-solid);
      border-bottom: 1px solid var(--border);
    }

    .list li.is-active { background: var(--accent-soft); }
    .list li.is-picked .opt-label { color: var(--accent); font-weight: 600; }
    .list li.is-disabled { opacity: 0.4; cursor: not-allowed; }

    .opt-meta {
      flex: 1 1 auto; min-width: 0; text-align: right;
      color: var(--text-faint); font-size: 0.74rem;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .empty { color: var(--text-faint); font-size: 0.8rem; cursor: default; }
  `],
})
export class SearchSelect {
  readonly options = input.required<Option[]>();
  readonly multiple = input(false);
  readonly max = input(Infinity);
  readonly placeholder = input('Cari…');
  readonly disabled = input(false);
  readonly selected = input<string[]>([]);

  readonly selectedChange = output<string[]>();

  protected readonly listId = `ls-${Math.random().toString(36).slice(2, 8)}`;
  protected readonly query = signal('');
  protected readonly open = signal(false);
  protected readonly active = signal(0);

  private readonly host = viewChild.required<ElementRef<HTMLInputElement>>('box');

  /** Selalu urut abjad, apa pun urutan dari server. */
  private readonly sorted = computed(() =>
    [...this.options()].sort((a, b) => a.label.localeCompare(b.label, 'en', { sensitivity: 'base' })),
  );

  private readonly matches = computed(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.sorted();
    if (!q) return all;
    // Yang diawali kata kunci didahulukan — mengetik "gar" harusnya
    // memunculkan Garu sebelum Magarula.
    const starts: Option[] = [], contains: Option[] = [];
    for (const o of all) {
      const l = o.label.toLowerCase();
      if (l.startsWith(q)) starts.push(o);
      else if (l.includes(q)) contains.push(o);
    }
    return [...starts, ...contains];
  });

  // ratusan <li> sederhana masih ringan; memotong daftar justru membuat persona "hilang"
  protected readonly visible = this.matches;

  /** Huruf pemisah sebelum item ke-i, hanya saat tidak sedang mencari. */
  protected letterAt(i: number): string | null {
    if (this.query().trim()) return null;
    const list = this.visible();
    const cur = list[i]?.label[0]?.toUpperCase() ?? '';
    const prev = i > 0 ? list[i - 1].label[0]?.toUpperCase() : null;
    return cur !== prev ? cur : null;
  }

  protected readonly placeholderText = computed(() => {
    if (!this.multiple()) return this.selected()[0] ?? this.placeholder();
    const n = this.selected().length;
    const cap = this.max();
    return n ? `${n}${cap === Infinity ? '' : '/' + cap} dipilih — tambah lagi…` : this.placeholder();
  });

  protected isSelected(v: string) { return this.selected().includes(v); }

  protected onType(e: Event) {
    this.query.set((e.target as HTMLInputElement).value);
    this.active.set(0);
    this.open.set(true);
  }

  protected onKey(e: KeyboardEvent) {
    const list = this.visible();
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        this.open.set(true);
        this.active.update(i => Math.min(i + 1, list.length - 1));
        this.scrollActive();
        break;
      case 'ArrowUp':
        e.preventDefault();
        this.active.update(i => Math.max(i - 1, 0));
        this.scrollActive();
        break;
      case 'Enter':
        if (this.open() && list[this.active()]) {
          e.preventDefault();
          this.choose(list[this.active()]);
        }
        break;
      case 'Escape':
        this.open.set(false);
        break;
      case 'Backspace':
        // Menghapus di kolom kosong membuang chip terakhir — kebiasaan yang
        // sudah melekat dari kolom penerima e-mail.
        if (this.multiple() && !this.query() && this.selected().length) {
          this.remove(this.selected()[this.selected().length - 1]);
        }
        break;
    }
  }

  private scrollActive() {
    queueMicrotask(() => {
      const el = document.querySelector(`#${this.listId} li.is-active`);
      el?.scrollIntoView({ block: 'nearest' });
    });
  }

  protected choose(o: Option) {
    if (o.disabled) return;

    if (!this.multiple()) {
      this.selectedChange.emit([o.value]);
      this.query.set('');
      this.open.set(false);
      this.host().nativeElement.blur();
      return;
    }

    const cur = this.selected();
    if (cur.includes(o.value)) { this.remove(o.value); return; }
    if (cur.length >= this.max()) return;

    this.selectedChange.emit([...cur, o.value]);
    this.query.set('');
  }

  protected remove(v: string) {
    this.selectedChange.emit(this.selected().filter(x => x !== v));
  }

  protected clear() { this.selectedChange.emit([]); }

  @HostListener('document:mousedown', ['$event'])
  protected onOutside(e: MouseEvent) {
    if (!(e.target as Node | null)) return;
    if (!(this.host().nativeElement.closest('.wrap')?.contains(e.target as Node))) {
      this.open.set(false);
    }
  }
}
