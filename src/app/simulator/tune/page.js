import TuningLab from '@/components/sim/TuningLab';

// Temporary: see the header of src/components/sim/TuningLab.js.
export const metadata = {
  title: 'Simulator tuning lab',
  robots: { index: false, follow: false },
};

export default function SimulatorTunePage() {
  return (
    <div className="min-h-screen bg-[#0f1117] text-white">
      <div className="mx-auto max-w-7xl px-6 py-8 sm:px-8">
        <TuningLab />
      </div>
    </div>
  );
}
