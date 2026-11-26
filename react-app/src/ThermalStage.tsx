import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Sparkles } from '@react-three/drei';
import { useRef } from 'react';
import type * as THREE from 'three';

function Cloche({ lifted, urgency }: { lifted: boolean; urgency: number }) {
  const dome = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!dome.current) return;
    const target = lifted ? 0.82 : 0.12;
    dome.current.position.y += (target - dome.current.position.y) * Math.min(1, delta * 3);
    dome.current.rotation.y += delta * 0.08;
  });

  return (
    <>
      <mesh position={[0, -0.15, 0]}>
        <cylinderGeometry args={[1.3, 1.3, 0.25, 48]} />
        <meshStandardMaterial color="#252321" roughness={0.78} metalness={0.35} />
      </mesh>
      <mesh position={[0, -0.015, 0]}>
        <cylinderGeometry args={[1.13, 1.18, 0.045, 48]} />
        <meshStandardMaterial color="#37332e" roughness={0.38} metalness={0.55} />
      </mesh>
      <mesh position={[0, 0.025, 0]}>
        <torusGeometry args={[0.91, 0.045, 12, 64]} />
        <meshStandardMaterial
          color={urgency > 0.75 ? '#c84b24' : '#9d4f30'}
          emissive="#c84b24"
          emissiveIntensity={0.18 + urgency * 0.8}
          metalness={0.82}
          roughness={0.3}
        />
      </mesh>
      <mesh position={[0, 0.23, 0]}>
        <cylinderGeometry args={[0.34, 0.42, 0.34, 32]} />
        <meshStandardMaterial color="#777064" roughness={0.25} metalness={0.7} />
      </mesh>
      <mesh position={[0, 0.405, 0]}>
        <sphereGeometry args={[0.38, 24, 16]} />
        <meshStandardMaterial color="#d29a5b" roughness={0.4} metalness={0.48} />
      </mesh>
      <group ref={dome} position={[0, 0.12, 0]}>
        <mesh>
          <sphereGeometry args={[0.92, 48, 32, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshPhysicalMaterial
            color="#a95b37"
            roughness={0.3}
            metalness={0.78}
            clearcoat={0.42}
            clearcoatRoughness={0.3}
            side={2}
          />
        </mesh>
        <mesh position={[0, 0.91, 0]}>
          <sphereGeometry args={[0.11, 20, 16]} />
          <meshStandardMaterial color="#d39a61" roughness={0.28} metalness={0.72} />
        </mesh>
        <mesh position={[0, 0.02, 0]}>
          <torusGeometry args={[0.92, 0.035, 10, 48]} />
          <meshStandardMaterial color="#6e3728" roughness={0.34} metalness={0.76} />
        </mesh>
      </group>
    </>
  );
}

function Steam() {
  const puffs = useRef<Array<THREE.Mesh | null>>([]);

  useFrame((state) => {
    puffs.current.forEach((puff, index) => {
      if (!puff) return;
      const phase = (state.clock.elapsedTime * 0.22 + index * 0.19) % 1;
      puff.position.set(
        Math.sin(state.clock.elapsedTime * 0.7 + index) * 0.17,
        0.62 + phase * 1.05,
        Math.cos(index * 2) * 0.14,
      );
      puff.scale.setScalar(0.35 + phase * 0.85);
    });
  });

  return (
    <group>
      {Array.from({ length: 5 }, (_, index) => (
        <mesh
          key={index}
          ref={(mesh) => { puffs.current[index] = mesh; }}
          position={[0, 0.8 + index * 0.1, 0]}
        >
          <sphereGeometry args={[0.13, 10, 10]} />
          <meshBasicMaterial color="#fff9ee" transparent opacity={0.13} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

export default function ThermalStage({ lifted, urgency }: { lifted: boolean; urgency: number }) {
  return (
    <div className="stage-canvas" aria-label="Interactive brushed copper cloche over a live induction ring">
      <Canvas
        camera={{ position: [0, 2.45, 4.7], fov: 34 }}
        dpr={[1, 1.5]}
        fallback={<div className="webgl-fallback">Copper cloche · thermal stage</div>}
      >
        <color attach="background" args={['#ede8dc']} />
        <ambientLight intensity={1.15} />
        <directionalLight position={[3, 5, 3]} intensity={2.2} color="#fff1d9" />
        <pointLight position={[-2, 2, -1]} intensity={0.8} color="#c84b24" />
        <Cloche lifted={lifted} urgency={urgency} />
        <Steam />
        <Sparkles count={14} scale={[1.6, 1.2, 1.6]} size={1.2} speed={0.2} opacity={0.2} color="#fff8eb" />
        <OrbitControls enablePan={false} enableZoom={false} enableDamping dampingFactor={0.08} />
      </Canvas>
    </div>
  );
}
