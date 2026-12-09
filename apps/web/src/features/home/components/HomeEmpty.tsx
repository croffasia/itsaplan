// What a home list says when it has nothing in the scope.
export default function HomeEmpty({ text }: { text: string }) {
  return <p className="px-3 py-6 text-sm text-muted-foreground">{text}</p>;
}
