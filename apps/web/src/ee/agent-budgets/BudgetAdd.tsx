'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { AgentBudgets, BudgetLimit, BudgetScope } from './useAgentBudgets';

// Picks a team, project or person without a budget yet, and a limit for it.
export default function BudgetAdd({
  candidates,
  taken,
  onAdd,
}: {
  candidates: AgentBudgets['candidates'];
  taken: Set<string>;
  onAdd: (budget: BudgetLimit) => void;
}) {
  const tz = useTranslations('zuna.agentBudgets');
  const [target, setTarget] = useState('');
  const [limit, setLimit] = useState('');
  const options: { value: string; label: string }[] = [
    ...candidates.teams.map((team) => ({ value: `team:${team.id}`, label: team.name })),
    ...candidates.projects.map((project) => ({
      value: `project:${project.id}`,
      label: `${project.name} · ${project.teamName}`,
    })),
    ...candidates.people.map((person) => ({ value: `person:${person.id}`, label: person.name })),
  ].filter((option) => !taken.has(option.value));
  const amount = Number(limit);
  const ready = target !== '' && limit !== '' && amount >= 0;

  function add() {
    if (!ready) return;
    const [scope, ...rest] = target.split(':');
    onAdd({ scope: scope as BudgetScope, targetId: rest.join(':'), limitUsd: amount });
    setTarget('');
    setLimit('');
  }

  return (
    <div className="flex flex-wrap items-center gap-2 pt-3">
      <Select value={target} onValueChange={setTarget}>
        <SelectTrigger aria-label={tz('target')} className="w-72">
          <SelectValue placeholder={tz('target')} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {tz(`scope.${option.value.split(':')[0] as BudgetScope}`)}: {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        type="number"
        min={0}
        step="0.01"
        placeholder={tz('limitPlaceholder')}
        aria-label={tz('limit')}
        className="w-32"
        value={limit}
        onChange={(e) => setLimit(e.target.value)}
      />
      <Button variant="outline" disabled={!ready} onClick={add}>
        <Plus />
        {tz('add')}
      </Button>
    </div>
  );
}
