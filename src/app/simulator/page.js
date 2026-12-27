import Simulator from '@/components/sim/Simulator';

export const metadata = {
  title: 'Season Simulator',
  description: 'Run an NHL club through a simulated 82-game season and playoffs, with players rated from real stats.',
};

export default function SimulatorPage() {
  return <Simulator />;
}
