import { prisma } from "./prisma";
import {
  DEFAULT_DEMO_ENTRANCES,
  generatePlotGrid,
  offsetLngLatByFeet,
} from "./geo";

// Generic neutral demo coordinates (geographic center of the contiguous US)
export const DEMO_CENTER_LAT = 39.8283;
export const DEMO_CENTER_LNG = -98.5795;

interface SampleBurialSeed {
  firstName: string;
  middleName?: string;
  lastName: string;
  maidenName?: string;
  birthDate: string;
  deathDate: string;
  burialDate: string;
  isVeteran: boolean;
  veteranBranch?: string;
  epitaph: string;
  obituary: string;
  monument: string;
  owner: string;
  funeralHome?: string;
}

const SECTION_A_SAMPLE_BURIALS: SampleBurialSeed[] = [
  {
    firstName: "John",
    middleName: "A.",
    lastName: "Doe",
    birthDate: "1935-03-14",
    deathDate: "2014-09-21",
    burialDate: "2014-09-25",
    isVeteran: true,
    veteranBranch: "U.S. Army",
    epitaph: "In loving memory.",
    obituary: "Sample memorial entry demonstrating a public veteran burial record.",
    monument: "Upright Gray Granite Marker",
    owner: "Doe Family Lot",
    funeralHome: "Example Memorial Chapel",
  },
  {
    firstName: "Jane",
    middleName: "M.",
    lastName: "Doe",
    maidenName: "Roe",
    birthDate: "1938-07-08",
    deathDate: "2019-11-03",
    burialDate: "2019-11-07",
    isVeteran: false,
    epitaph: "Forever in our hearts.",
    obituary: "Sample memorial biography demonstrating maiden name and family lot search.",
    monument: "Upright Gray Granite Marker",
    owner: "Doe Family Lot",
    funeralHome: "Example Memorial Chapel",
  },
];

const SECTION_B_SAMPLE_RECORDS: Record<number, SampleBurialSeed> = {
  0: {
    firstName: "Richard",
    middleName: "E.",
    lastName: "Roe",
    birthDate: "1942-05-19",
    deathDate: "2020-07-08",
    burialDate: "2020-07-12",
    isVeteran: true,
    veteranBranch: "U.S. Navy",
    epitaph: "At peace.",
    obituary: "Placeholder interment record for demonstrating Walk-to-Plot directions.",
    monument: "Beveled Granite Marker",
    owner: "Roe Family Trust",
    funeralHome: "Community Funeral Service",
  },
  1: {
    firstName: "Mary",
    middleName: "L.",
    lastName: "Roe",
    birthDate: "1945-10-12",
    deathDate: "2022-02-18",
    burialDate: "2022-02-22",
    isVeteran: false,
    epitaph: "Always remembered.",
    obituary: "Placeholder companion lot interment record for demo purposes.",
    monument: "Beveled Granite Marker",
    owner: "Roe Family Trust",
    funeralHome: "Community Funeral Service",
  },
};

const SECTION_C_SAMPLE_BURIALS: SampleBurialSeed[] = [
  {
    firstName: "Alex",
    middleName: "J.",
    lastName: "Sample",
    birthDate: "1950-02-18",
    deathDate: "2023-11-09",
    burialDate: "2023-11-14",
    isVeteran: false,
    epitaph: "Rest in peace.",
    obituary: "Generic sample burial record for testing search and filtering.",
    monument: "Flat Bronze Marker",
    owner: "Sample Family",
    funeralHome: "Example Funeral Home",
  },
  {
    firstName: "Pat",
    middleName: "C.",
    lastName: "Example",
    birthDate: "1948-09-12",
    deathDate: "2024-04-17",
    burialDate: "2024-04-22",
    isVeteran: true,
    veteranBranch: "U.S. Air Force",
    epitaph: "Honored for service.",
    obituary: "Generic veteran honor roll placeholder entry.",
    monument: "Flat Granite Marker",
    owner: "Example Family",
    funeralHome: "Example Funeral Home",
  },
];

export async function clearAllPlotsOnly() {
  const cemetery = await prisma.cemetery.findFirst();
  if (!cemetery) return { cleared: false };
  await prisma.interment.deleteMany();
  await prisma.deed.deleteMany();
  await prisma.plot.deleteMany();
  await prisma.section.deleteMany({ where: { cemeteryId: cemetery.id } });
  return {
    cleared: true,
    message: `Cleared all sections and plots for ${cemetery.name}. Ready to survey & generate custom rows directly over satellite imagery.`,
  };
}

export async function seedDatabase(forceReset = false) {
  const existing = await prisma.cemetery.findFirst();
  if (existing && !forceReset) {
    return { seeded: false, message: `${existing.name} already loaded` };
  }

  await prisma.interment.deleteMany();
  await prisma.deed.deleteMany();
  await prisma.plot.deleteMany();
  await prisma.section.deleteMany();
  await prisma.cemetery.deleteMany();

  const mainEntrance = DEFAULT_DEMO_ENTRANCES[1];

  const cemetery = await prisma.cemetery.create({
    data: {
      name: "Sample Memorial Cemetery",
      slug: "sample-memorial-cemetery",
      description:
        "Demonstration cemetery workspace with sample sections, plots, Right of Interment (ROI) deeds, and placeholder memorial records. Use Site Configuration to set your cemetery's real name, address, entrance gates, and map bounds.",
      address: "100 Memorial Drive",
      city: "Anytown",
      state: "US",
      zip: "00000",
      hours: "Gate Open Dawn to Dusk",
      phone: "(555) 010-0100",
      email: "office@example.com",
      centerLat: DEMO_CENTER_LAT,
      centerLng: DEMO_CENTER_LNG,
      defaultZoom: 18.0,
      entranceLat: mainEntrance.lat,
      entranceLng: mainEntrance.lng,
      entranceLabel: mainEntrance.name,
      entrancesJson: JSON.stringify(DEFAULT_DEMO_ENTRANCES),
    },
  });

  // Section A — West Lawn
  const [secALng, secALat] = offsetLngLatByFeet(
    DEMO_CENTER_LNG,
    DEMO_CENTER_LAT,
    -150,
    15
  );
  const secAGrid = generatePlotGrid({
    originLng: secALng,
    originLat: secALat,
    bearingDeg: 0,
    rows: 4,
    cols: 10,
    widthFt: 4.0,
    lengthFt: 8.5,
    colGapFt: 0.5,
    rowGapFt: 3.5,
    sectionCode: "A",
    rowLabelStyle: "ALPHA",
    rowStartNumber: 1,
    plotStartNumber: 1,
    numberingDirection: "LEFT_TO_RIGHT",
    plotsPerLot: 4,
    lotStartNumber: 101,
    plotType: "STANDARD",
    defaultStatus: "AVAILABLE",
    defaultPrice: 1200,
    capacity: 2,
  });

  const secA = await prisma.section.create({
    data: {
      cemeteryId: cemetery.id,
      name: "Section A — West Lawn",
      code: "A",
      color: "#3b82f6",
      description: "Sample four-grave family lots on the western lawn.",
      boundaryGeoJson: JSON.stringify(secAGrid.boundary),
    },
  });

  // Section B — Central Family Lots
  const [secBLng, secBLat] = offsetLngLatByFeet(
    DEMO_CENTER_LNG,
    DEMO_CENTER_LAT,
    -55,
    15
  );
  const secBGrid = generatePlotGrid({
    originLng: secBLng,
    originLat: secBLat,
    bearingDeg: 0,
    rows: 4,
    cols: 8,
    widthFt: 4.0,
    lengthFt: 8.5,
    colGapFt: 0.5,
    rowGapFt: 4.0,
    sectionCode: "B",
    rowLabelStyle: "ALPHA",
    rowStartNumber: 1,
    plotStartNumber: 1,
    numberingDirection: "LEFT_TO_RIGHT",
    plotsPerLot: 4,
    lotStartNumber: 201,
    plotType: "STANDARD",
    defaultStatus: "AVAILABLE",
    defaultPrice: 1200,
    capacity: 2,
  });

  const secB = await prisma.section.create({
    data: {
      cemeteryId: cemetery.id,
      name: "Section B — Central Lawn",
      code: "B",
      color: "#6366f1",
      description: "Central lawn section with sample companion and family lots.",
      boundaryGeoJson: JSON.stringify(secBGrid.boundary),
    },
  });

  // Section C — East Memorial Garden
  const [secCLng, secCLat] = offsetLngLatByFeet(
    DEMO_CENTER_LNG,
    DEMO_CENTER_LAT,
    35,
    15
  );
  const secCGrid = generatePlotGrid({
    originLng: secCLng,
    originLat: secCLat,
    bearingDeg: 0,
    rows: 4,
    cols: 10,
    widthFt: 4.0,
    lengthFt: 8.5,
    colGapFt: 0.5,
    rowGapFt: 3.5,
    sectionCode: "C",
    rowLabelStyle: "ALPHA",
    rowStartNumber: 1,
    plotStartNumber: 1,
    numberingDirection: "LEFT_TO_RIGHT",
    plotsPerLot: 2,
    lotStartNumber: 301,
    plotType: "STANDARD",
    defaultStatus: "AVAILABLE",
    defaultPrice: 1200,
    capacity: 2,
  });

  const secC = await prisma.section.create({
    data: {
      cemeteryId: cemetery.id,
      name: "Section C — East Garden",
      code: "C",
      color: "#10b981",
      description: "Active inventory section with available pre-need plots.",
      boundaryGeoJson: JSON.stringify(secCGrid.boundary),
    },
  });

  // Section D — South Lawn
  const [secDLng, secDLat] = offsetLngLatByFeet(
    DEMO_CENTER_LNG,
    DEMO_CENTER_LAT,
    -130,
    -75
  );
  const secDGrid = generatePlotGrid({
    originLng: secDLng,
    originLat: secDLat,
    bearingDeg: 0,
    rows: 3,
    cols: 10,
    widthFt: 4.0,
    lengthFt: 8.5,
    colGapFt: 0.5,
    rowGapFt: 3.5,
    sectionCode: "D",
    rowLabelStyle: "ALPHA",
    rowStartNumber: 1,
    plotStartNumber: 1,
    numberingDirection: "LEFT_TO_RIGHT",
    plotsPerLot: 1,
    lotStartNumber: 1,
    plotType: "STANDARD",
    defaultStatus: "AVAILABLE",
    defaultPrice: 1200,
    capacity: 2,
  });

  const secD = await prisma.section.create({
    data: {
      cemeteryId: cemetery.id,
      name: "Section D — South Lawn",
      code: "D",
      color: "#14b8a6",
      description: "Southern lawn section with open single spaces.",
      boundaryGeoJson: JSON.stringify(secDGrid.boundary),
    },
  });

  // Community Mausoleum (MAUS)
  const [mausLng, mausLat] = offsetLngLatByFeet(
    DEMO_CENTER_LNG,
    DEMO_CENTER_LAT,
    15,
    -65
  );
  const mausGrid = generatePlotGrid({
    originLng: mausLng,
    originLat: mausLat,
    bearingDeg: 90,
    rows: 2,
    cols: 6,
    widthFt: 3.8,
    lengthFt: 7.8,
    colGapFt: 0.3,
    rowGapFt: 2.5,
    sectionCode: "MAUS",
    rowLabelStyle: "ALPHA",
    rowStartNumber: 1,
    plotStartNumber: 1,
    numberingDirection: "LEFT_TO_RIGHT",
    plotsPerLot: 1,
    lotStartNumber: 1,
    plotType: "MAUSOLEUM",
    defaultStatus: "AVAILABLE",
    defaultPrice: 2400,
    capacity: 2,
  });

  const mausSection = await prisma.section.create({
    data: {
      cemeteryId: cemetery.id,
      name: "Community Mausoleum",
      code: "MAUS",
      color: "#f59e0b",
      description: "Sample mausoleum crypt section.",
      boundaryGeoJson: JSON.stringify(mausGrid.boundary),
    },
  });

  let deedSeq = 100100;

  // Populate Section A
  for (let i = 0; i < secAGrid.plots.length; i++) {
    const p = secAGrid.plots[i];
    const sample = SECTION_A_SAMPLE_BURIALS[i];
    const isReserved = !sample && (i === 4 || i === 5);
    const status = sample ? "OCCUPIED" : isReserved ? "RESERVED" : "AVAILABLE";

    const plotRec = await prisma.plot.create({
      data: {
        cemeteryId: cemetery.id,
        sectionId: secA.id,
        plotNumber: p.plotNumber,
        rowLabel: p.rowLabel,
        lotNumber: p.lotNumber,
        graveNumber: p.graveNumber,
        plotType: p.plotType,
        status,
        capacity: p.capacity,
        price: p.price,
        widthFt: p.widthFt,
        lengthFt: p.lengthFt,
        rotationDeg: p.rotationDeg,
        lat: p.lat,
        lng: p.lng,
        geometryGeoJson: JSON.stringify(p.geometry),
        monumentType: sample ? sample.monument : null,
      },
    });

    if (sample || isReserved) {
      deedSeq++;
      await prisma.deed.create({
        data: {
          plotId: plotRec.id,
          deedNumber: `ROI-${deedSeq}`,
          ownerName: sample
            ? sample.owner
            : `Sample Deed Holder (${p.plotNumber})`,
          purchaseDate: "2018-05-10",
          purchasePrice: p.price,
          status: "ACTIVE",
          notes: "Sample Right of Interment record",
        },
      });
    }

    if (sample) {
      await prisma.interment.create({
        data: {
          plotId: plotRec.id,
          firstName: sample.firstName,
          middleName: sample.middleName || null,
          lastName: sample.lastName,
          maidenName: sample.maidenName || null,
          birthDate: sample.birthDate,
          deathDate: sample.deathDate,
          burialDate: sample.burialDate,
          intermentType: "FULL_BURIAL",
          isVeteran: sample.isVeteran,
          veteranBranch: sample.veteranBranch || null,
          epitaph: sample.epitaph,
          obituary: sample.obituary,
          funeralHome: sample.funeralHome || null,
          isPublic: true,
        },
      });
    }
  }

  // Populate Section B
  for (let i = 0; i < secBGrid.plots.length; i++) {
    const p = secBGrid.plots[i];
    const sample = SECTION_B_SAMPLE_RECORDS[i];
    const isReserved = !sample && (i === 2 || i === 3);
    const status = sample ? "OCCUPIED" : isReserved ? "RESERVED" : "AVAILABLE";

    const plotRec = await prisma.plot.create({
      data: {
        cemeteryId: cemetery.id,
        sectionId: secB.id,
        plotNumber: p.plotNumber,
        rowLabel: p.rowLabel,
        lotNumber: p.lotNumber,
        graveNumber: p.graveNumber,
        plotType: p.plotType,
        status,
        capacity: p.capacity,
        price: p.price,
        widthFt: p.widthFt,
        lengthFt: p.lengthFt,
        rotationDeg: p.rotationDeg,
        lat: p.lat,
        lng: p.lng,
        geometryGeoJson: JSON.stringify(p.geometry),
        monumentType: sample ? sample.monument : null,
      },
    });

    if (sample || isReserved) {
      deedSeq++;
      await prisma.deed.create({
        data: {
          plotId: plotRec.id,
          deedNumber: `ROI-${deedSeq}`,
          ownerName: sample
            ? sample.owner
            : `Sample Deed Holder (${p.plotNumber})`,
          purchaseDate: "2020-06-15",
          purchasePrice: p.price,
          status: "ACTIVE",
        },
      });
    }

    if (sample) {
      await prisma.interment.create({
        data: {
          plotId: plotRec.id,
          firstName: sample.firstName,
          middleName: sample.middleName || null,
          lastName: sample.lastName,
          maidenName: sample.maidenName || null,
          birthDate: sample.birthDate,
          deathDate: sample.deathDate,
          burialDate: sample.burialDate,
          intermentType: "FULL_BURIAL",
          isVeteran: sample.isVeteran,
          veteranBranch: sample.veteranBranch || null,
          epitaph: sample.epitaph,
          obituary: sample.obituary,
          funeralHome: sample.funeralHome || null,
          isPublic: true,
        },
      });
    }
  }

  // Populate Section C
  for (let i = 0; i < secCGrid.plots.length; i++) {
    const p = secCGrid.plots[i];
    const sample = SECTION_C_SAMPLE_BURIALS[i];
    const isReserved = !sample && (i === 4 || i === 5);
    const status = sample ? "OCCUPIED" : isReserved ? "RESERVED" : "AVAILABLE";

    const plotRec = await prisma.plot.create({
      data: {
        cemeteryId: cemetery.id,
        sectionId: secC.id,
        plotNumber: p.plotNumber,
        rowLabel: p.rowLabel,
        lotNumber: p.lotNumber,
        graveNumber: p.graveNumber,
        plotType: p.plotType,
        status,
        capacity: p.capacity,
        price: p.price,
        widthFt: p.widthFt,
        lengthFt: p.lengthFt,
        rotationDeg: p.rotationDeg,
        lat: p.lat,
        lng: p.lng,
        geometryGeoJson: JSON.stringify(p.geometry),
        monumentType: sample ? sample.monument : null,
      },
    });

    if (sample || isReserved) {
      deedSeq++;
      await prisma.deed.create({
        data: {
          plotId: plotRec.id,
          deedNumber: `ROI-${deedSeq}`,
          ownerName: sample
            ? sample.owner
            : `Pre-Need Deed Holder (${p.plotNumber})`,
          ownerPhone: "(555) 010-0148",
          purchaseDate: "2022-09-10",
          purchasePrice: p.price,
          status: "ACTIVE",
        },
      });
    }

    if (sample) {
      await prisma.interment.create({
        data: {
          plotId: plotRec.id,
          firstName: sample.firstName,
          middleName: sample.middleName || null,
          lastName: sample.lastName,
          maidenName: sample.maidenName || null,
          birthDate: sample.birthDate,
          deathDate: sample.deathDate,
          burialDate: sample.burialDate,
          intermentType: "FULL_BURIAL",
          isVeteran: sample.isVeteran,
          veteranBranch: sample.veteranBranch || null,
          epitaph: sample.epitaph,
          obituary: sample.obituary,
          funeralHome: sample.funeralHome || null,
          isPublic: true,
        },
      });
    }
  }

  // Populate Section D
  for (let i = 0; i < secDGrid.plots.length; i++) {
    const p = secDGrid.plots[i];
    const status = i === 0 ? "RESERVED" : "AVAILABLE";
    const plotRec = await prisma.plot.create({
      data: {
        cemeteryId: cemetery.id,
        sectionId: secD.id,
        plotNumber: p.plotNumber,
        rowLabel: p.rowLabel,
        lotNumber: p.lotNumber,
        graveNumber: p.graveNumber,
        plotType: p.plotType,
        status,
        capacity: p.capacity,
        price: p.price,
        widthFt: p.widthFt,
        lengthFt: p.lengthFt,
        rotationDeg: p.rotationDeg,
        lat: p.lat,
        lng: p.lng,
        geometryGeoJson: JSON.stringify(p.geometry),
      },
    });

    if (status === "RESERVED") {
      deedSeq++;
      await prisma.deed.create({
        data: {
          plotId: plotRec.id,
          deedNumber: `ROI-${deedSeq}`,
          ownerName: `Pre-Need Deed Holder (${p.plotNumber})`,
          purchaseDate: "2024-05-18",
          purchasePrice: p.price,
          status: "ACTIVE",
        },
      });
    }
  }

  // Populate Community Mausoleum
  for (let i = 0; i < mausGrid.plots.length; i++) {
    const p = mausGrid.plots[i];
    await prisma.plot.create({
      data: {
        cemeteryId: cemetery.id,
        sectionId: mausSection.id,
        plotNumber: p.plotNumber,
        rowLabel: p.rowLabel,
        lotNumber: null,
        graveNumber: p.graveNumber,
        plotType: "MAUSOLEUM",
        status: i === 0 ? "RESERVED" : "AVAILABLE",
        capacity: 2,
        price: p.price,
        widthFt: p.widthFt,
        lengthFt: p.lengthFt,
        rotationDeg: p.rotationDeg,
        lat: p.lat,
        lng: p.lng,
        geometryGeoJson: JSON.stringify(p.geometry),
        monumentType: "Cut Stone Mausoleum Crypt",
      },
    });
  }

  return {
    seeded: true,
    cemeteryId: cemetery.id,
    message:
      "Loaded Sample Memorial Cemetery with Sections A–D and Community Mausoleum.",
  };
}
