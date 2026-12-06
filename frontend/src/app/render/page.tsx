"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Canvas, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { ArrowLeft, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { API_URL } from "@/lib/api";

const MODEL_ID_PATTERN = /^[0-9a-f-]{36}$/i;

function Controls() {
  const camera = useThree((state) => state.camera);
  const domElement = useThree((state) => state.gl.domElement);

  useEffect(() => {
    const controls = new OrbitControls(camera, domElement);
    return () => controls.dispose();
  }, [camera, domElement]);

  return null;
}

function Model({ geometry }: { geometry: THREE.BufferGeometry }) {
  const camera = useThree((state) => state.camera);

  // Frame the model: back the camera off far enough to see the whole thing.
  useEffect(() => {
    const radius = geometry.boundingSphere?.radius || 1;
    camera.position.set(radius * 1.6, radius * 1.2, radius * 1.6);
    camera.near = radius / 100;
    camera.far = radius * 100;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera, geometry]);

  return (
    // OpenSCAD is Z-up, three.js is Y-up.
    <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]}>
      <meshStandardMaterial color="#6366f1" metalness={0.1} roughness={0.6} />
    </mesh>
  );
}

function Viewer() {
  const modelId = useSearchParams().get("id");
  const validId = modelId && MODEL_ID_PATTERN.test(modelId) ? modelId : null;
  const stlUrl = validId ? `${API_URL}/stl/${validId}.stl` : null;

  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!stlUrl) return;
    let cancelled = false;
    let loaded: THREE.BufferGeometry | null = null;

    setGeometry(null);
    setError(null);

    fetch(stlUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`Model not found (HTTP ${res.status})`);
        return res.arrayBuffer();
      })
      .then((buffer) => {
        if (cancelled) return;
        loaded = new STLLoader().parse(buffer);
        loaded.center();
        loaded.computeVertexNormals();
        loaded.computeBoundingSphere();
        setGeometry(loaded);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load model");
      });

    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, [stlUrl]);

  return (
    <div className="h-screen flex flex-col bg-slate-100 dark:bg-slate-900">
      <header className="border-b bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm px-4 py-3 flex items-center justify-between">
        <Button asChild variant="ghost">
          <Link href="/">
            <ArrowLeft className="w-4 h-4 mr-2" />
            New sketch
          </Link>
        </Button>
        {stlUrl && geometry && (
          <Button asChild>
            <a href={stlUrl} download>
              <Download className="w-4 h-4 mr-2" />
              Download STL
            </a>
          </Button>
        )}
      </header>

      <div className="flex-1 relative">
        {!stlUrl ? (
          <Message>No model selected. Go back and generate one from a sketch.</Message>
        ) : error ? (
          <Message>{error}</Message>
        ) : !geometry ? (
          <Message>Loading model…</Message>
        ) : (
          <>
            <Canvas camera={{ fov: 45 }}>
              <ambientLight intensity={0.6} />
              <directionalLight position={[5, 10, 7]} intensity={1.5} />
              <directionalLight position={[-5, -3, -7]} intensity={0.5} />
              <Model geometry={geometry} />
              <Controls />
            </Canvas>
            <p className="absolute bottom-4 inset-x-0 text-center text-sm text-slate-500 pointer-events-none">
              Drag to rotate · scroll to zoom · right-drag to pan
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center p-8 text-center text-slate-600 dark:text-slate-400">
      {children}
    </div>
  );
}

export default function RenderPage() {
  return (
    <Suspense fallback={null}>
      <Viewer />
    </Suspense>
  );
}
