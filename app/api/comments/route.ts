import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { blogData } from '@/lib/blog-data';
import { z } from 'zod';
import { NotificationType } from '@prisma/client';
import { notifyTeamSafely } from '@/lib/notifications/notify';

// Schéma de validation pour les commentaires
const commentSchema = z.object({
  name: z.string().min(2, 'Le nom doit contenir au moins 2 caractères'),
  email: z.string().email('Email invalide'),
  content: z.string().min(10, 'Le commentaire doit contenir au moins 10 caractères'),
  articleId: z.string().min(1, 'ID de l\'article requis'),
  captchaToken: z.string().min(1, 'Token reCAPTCHA requis'),
});

export async function POST(request: NextRequest) {
  try {
    
    const body = await request.json();
    
    // Validation des données
    const validatedData = commentSchema.parse(body);
    
    // Vérification du reCAPTCHA
    const recaptchaSecretKey = process.env.RECAPTCHA_SECRET_KEY;
    if (!recaptchaSecretKey) {
      return NextResponse.json(
        { error: 'Configuration reCAPTCHA manquante' },
        { status: 500 }
      );
    }

    const recaptchaResponse = await fetch('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        secret: recaptchaSecretKey,
        response: validatedData.captchaToken,
      }),
    });

    const recaptchaData = await recaptchaResponse.json();
    
    if (!recaptchaData.success) {
      return NextResponse.json(
        { error: 'Vérification reCAPTCHA échouée. Veuillez réessayer.' },
        { status: 400 }
      );
    }
    
    // Vérifier que l'article existe dans blog-data.ts
    const article = blogData.find(a => a.id === validatedData.articleId);
    
    if (!article) {
      return NextResponse.json(
        { error: 'Article non trouvé' },
        { status: 404 }
      );
    }
    
    
    // Créer le commentaire
    const comment = await prisma.comment.create({
      data: {
        name: validatedData.name,
        email: validatedData.email,
        content: validatedData.content,
        articleId: validatedData.articleId,
        isApproved: true, // Approuver automatiquement si le captcha est valide
      },
    });
    
    
    // L'équipe est prévenue par une notification (plus d'e-mail interne).
    await notifyTeamSafely({
      type: NotificationType.BLOG_COMMENT,
      metadata: {
        name: validatedData.name,
        articleTitle: article.title,
        articleSlug: article.slug,
        excerpt: validatedData.content.replace(/\s+/g, ' ').trim().slice(0, 140),
        commentId: comment.id,
      },
    });

    return NextResponse.json(
      { 
        message: 'Commentaire soumis avec succès',
        comment: {
          id: comment.id,
          name: comment.name,
          content: comment.content,
          createdAt: comment.createdAt,
          isApproved: comment.isApproved,
        }
      },
      { status: 201 }
    );
    
  } catch (error) {
    console.error('❌ Erreur lors de la création du commentaire:', error);
    
    if (error instanceof z.ZodError) {
      console.log('🔍 Erreurs de validation:', error.issues);
      return NextResponse.json(
        { error: 'Données invalides', details: error.issues },
        { status: 400 }
      );
    }
    
    return NextResponse.json(
      { error: 'Erreur interne du serveur' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const articleId = searchParams.get('articleId');
    
    if (!articleId) {
      return NextResponse.json(
        { error: 'ID de l\'article requis' },
        { status: 400 }
      );
    }
    
    // Seuls les commentaires approuves sont exposes, et uniquement leurs champs
    // publics : cette route est publique, l'adresse e-mail de l'auteur ne doit
    // pas en sortir.
    const comments = await prisma.comment.findMany({
      where: {
        articleId,
        isApproved: true,
      },
      select: {
        id: true,
        name: true,
        content: true,
        createdAt: true,
        isApproved: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
    
    return NextResponse.json({ comments });
    
  } catch (error) {
    console.error('Erreur lors de la récupération des commentaires:', error);
    return NextResponse.json(
      { error: 'Erreur interne du serveur' },
      { status: 500 }
    );
  }
}
