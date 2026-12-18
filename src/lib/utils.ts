// `cn` is shadcn's own class-name merge package. The shadcn CLI writes `from "cn"` into every
// component it adds, so this re-export only keeps the `@/lib/utils` path in components.json valid.
export { cn } from 'cn';
