import { Role, SkillCategory, UserStatus } from "@prisma/client";
import { hash } from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const artists = [
  {
    slug: "nina-azevedo",
    stageName: "Nina Azevedo",
    city: "São Paulo",
    state: "SP",
    description: "Cantora de MPB com repertório brasileiro contemporâneo.",
    genre: "MPB",
    skills: ["Voz", "Violão"],
    priceMin: 550,
    latitude: -23.5505,
    longitude: -46.6333,
  },
  {
    slug: "caio-nascimento",
    stageName: "Caio Nascimento",
    city: "Campinas",
    state: "SP",
    description: "Voz e violão em versões acústicas para encontros e celebrações.",
    genre: "MPB",
    skills: ["Voz", "Violão"],
    priceMin: 700,
    latitude: -22.9056,
    longitude: -47.0608,
  },
  {
    slug: "luiza-mendonca",
    stageName: "Luiza Mendonça",
    city: "Salvador",
    state: "BA",
    description: "Intérprete de MPB e ritmos brasileiros, com show intimista e autoral.",
    genre: "MPB",
    skills: ["Voz", "Piano"],
    priceMin: 900,
    latitude: -12.9777,
    longitude: -38.5016,
  },
  {
    slug: "lara-monteiro",
    stageName: "Lara Monteiro",
    city: "Curitiba",
    state: "PR",
    description: "Guitarrista e vocalista com repertório de rock nacional e internacional.",
    genre: "Rock",
    skills: ["Voz", "Guitarra"],
    priceMin: 1200,
    latitude: -25.4284,
    longitude: -49.2733,
  },
  {
    slug: "horizonte-eletrico",
    stageName: "Horizonte Elétrico",
    city: "Porto Alegre",
    state: "RS",
    description: "Banda de rock para festas e eventos, com repertório de clássicos e novidades.",
    genre: "Rock",
    skills: ["Voz", "Guitarra", "Bateria"],
    priceMin: 2800,
    latitude: -30.0346,
    longitude: -51.2177,
  },
  {
    slug: "davi-campos",
    stageName: "Davi Campos",
    city: "Goiânia",
    state: "GO",
    description: "Cantor sertanejo com repertório atual e clássicos do gênero.",
    genre: "Sertanejo",
    skills: ["Voz", "Violão"],
    priceMin: 850,
    latitude: -16.6869,
    longitude: -49.2648,
  },
  {
    slug: "rafael-duarte",
    stageName: "Rafael Duarte",
    city: "Belo Horizonte",
    state: "MG",
    description: "Voz, viola caipira e sucessos sertanejos para eventos especiais.",
    genre: "Sertanejo",
    skills: ["Voz", "Viola caipira"],
    priceMin: 1100,
    latitude: -19.9167,
    longitude: -43.9345,
  },
  {
    slug: "joana-ribeiro",
    stageName: "Joana Ribeiro",
    city: "Rio de Janeiro",
    state: "RJ",
    description: "Cantora de jazz com repertório de standards e releituras brasileiras.",
    genre: "Jazz",
    skills: ["Voz", "Saxofone"],
    priceMin: 1800,
    latitude: -22.9068,
    longitude: -43.1729,
  },
  {
    slug: "theo-vasconcelos",
    stageName: "Theo Vasconcelos",
    city: "Brasília",
    state: "DF",
    description: "Pianista de jazz para recepções, coquetéis e eventos corporativos.",
    genre: "Jazz",
    skills: ["Piano", "Contrabaixo"],
    priceMin: 1500,
    latitude: -15.7939,
    longitude: -47.8828,
  },
] as const;

const palettes = [
  ["#7c3aed", "#db2777"],
  ["#2563eb", "#9333ea"],
  ["#be123c", "#7c3aed"],
  ["#0f766e", "#2563eb"],
] as const;
const demoClientEmail = "demo-cliente@showcase.demo";

function avatarDataUri(stageName: string, index: number) {
  const initials = stageName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const [start, end] = palettes[index % palettes.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${start}"/><stop offset="1" stop-color="${end}"/></linearGradient></defs><rect width="640" height="420" fill="url(#g)"/><circle cx="530" cy="70" r="150" fill="#fff" opacity=".08"/><circle cx="70" cy="400" r="190" fill="#000" opacity=".12"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#fff" font-family="Arial,sans-serif" font-size="128" font-weight="700">${initials}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

async function seedDemo() {
  const force = process.argv.includes("--force");
  const demoEmails = artists.map(({ slug }) => `demo-${slug}@showcase.demo`);
  const existingMusicians = await prisma.musician.findMany({
    select: { user: { select: { email: true } } },
  });
  const realMusicians = existingMusicians.filter(
    ({ user }) => !demoEmails.includes(user.email),
  );
  if (realMusicians.length > 0 && !force) {
    console.info(
      `Seed demo ignorado: já existem ${realMusicians.length} músico(s) fora da lista de contas demo.`,
    );
    return;
  }
  if (force && realMusicians.length > 0) {
    console.info(
      `Modo --force: mantendo os ${realMusicians.length} músico(s) fora da lista e criando apenas contas demo ausentes.`,
    );
  }

  const password = process.env.DEMO_SEED_PASSWORD;
  if (
    !password ||
    password.length < 20 ||
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^a-zA-Z0-9]/.test(password)
  ) {
    throw new Error(
      "Defina DEMO_SEED_PASSWORD com pelo menos 20 caracteres, incluindo maiúsculas, minúsculas, número e símbolo.",
    );
  }

  const conflictingUsers = await prisma.user.findMany({
    where: {
      OR: [
        { email: { in: demoEmails }, role: { not: Role.MUSICIAN } },
        { email: demoClientEmail, role: { not: Role.CLIENT } },
      ],
    },
    select: { email: true },
  });
  if (conflictingUsers.length > 0) {
    throw new Error(
      `E-mails demo já vinculados a contas com papel incompatível: ${conflictingUsers.map(({ email }) => email).join(", ")}`,
    );
  }

  const passwordHash = await hash(password, 12);
  const genreIds = new Map<string, string>();
  const skillIds = new Map<string, string>();

  const demoClient = await prisma.user.upsert({
    where: { email: demoClientEmail },
    update: {},
    create: {
      email: demoClientEmail,
      passwordHash,
      name: "Cliente Demonstração",
      role: Role.CLIENT,
      status: UserStatus.ACTIVE,
      emailVerified: new Date(),
    },
    select: { id: true },
  });
  await prisma.client.upsert({
    where: { userId: demoClient.id },
    update: { latitude: -23.5505, longitude: -46.6333 },
    create: {
      userId: demoClient.id,
      latitude: -23.5505,
      longitude: -46.6333,
    },
  });

  for (const artist of artists) {
    const genre = await prisma.genre.upsert({
      where: { name: artist.genre },
      update: {},
      create: { name: artist.genre },
      select: { id: true },
    });
    genreIds.set(artist.genre, genre.id);
    for (const name of artist.skills) {
      const slug = name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const skill = await prisma.skill.upsert({
        where: { slug },
        update: {},
        create: {
          name,
          slug,
          category: name === "Voz" ? SkillCategory.VOCAL : SkillCategory.INSTRUMENT,
          synonyms: [],
        },
        select: { id: true },
      });
      skillIds.set(name, skill.id);
    }
  }

  let created = 0;
  for (const [index, artist] of artists.entries()) {
    const email = `demo-${artist.slug}@showcase.demo`;
    const user = await prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
        passwordHash,
        name: artist.stageName,
        role: Role.MUSICIAN,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
      },
      select: { id: true, musician: { select: { id: true } } },
    });
    await prisma.musician.upsert({
      where: { userId: user.id },
      update: {
        latitude: artist.latitude,
        longitude: artist.longitude,
        serviceRadiusKm: 1200,
      },
      create: {
        userId: user.id,
        stageName: artist.stageName,
        bio: `${artist.description} Atende em ${artist.city}, ${artist.state}.`,
        photoUrl: avatarDataUri(artist.stageName, index),
        priceMin: artist.priceMin,
        priceMax: Math.round(artist.priceMin * 1.6),
        latitude: artist.latitude,
        longitude: artist.longitude,
        serviceRadiusKm: 1200,
        genres: {
          create: {
            genre: { connect: { id: genreIds.get(artist.genre)! } },
          },
        },
        skills: {
          create: artist.skills.map((name) => ({
            skill: { connect: { id: skillIds.get(name)! } },
            level: "Profissional",
          })),
        },
      },
    });
    if (!user.musician) created += 1;
  }

  console.info(`Seed demo concluído: ${created} músico(s) criado(s), ${artists.length} conta(s) demo disponíveis.`);
}

seedDemo()
  .catch((error: unknown) => {
    console.error("Falha ao executar seed demo:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
