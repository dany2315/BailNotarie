"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2, Eye, EyeOff } from "lucide-react";
import { signIn, useSession } from "@/lib/auth-client";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { authErrorMessage } from "@/lib/auth-error-message";

const loginSchema = z.object({
  email: z.string().trim().min(1, "Indiquez votre adresse e-mail").email("Adresse e-mail invalide"),
  password: z.string().min(1, "Indiquez votre mot de passe").min(6, "Le mot de passe doit contenir au moins 6 caractères"),
});

type LoginFormData = z.infer<typeof loginSchema>;

/** Page de l'équipe demandée avant la connexion (ex. clic sur une alerte), sinon l'accueil de l'équipe. */
function adminTarget(): string {
  if (typeof window === "undefined") return "/interface";
  const next = new URLSearchParams(window.location.search).get("next");
  return next && /^\/interface(\/|\?|$)/.test(next) && !next.startsWith("//") ? next : "/interface";
}

export default function LoginPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState<LoginFormData>({
    email: "",
    password: "",
  });

  // Rediriger vers le dashboard approprié si l'utilisateur est déjà connecté
  useEffect(() => {
    async function checkAndRedirect() {
      if (isPending) {
        return;
      }

      if (session?.user) {
        try {
          // Récupérer les informations de l'utilisateur pour déterminer où le rediriger
          const userResponse = await fetch("/api/user/current");
          const userData = await userResponse.json();
          
          if (userData.isAuthenticated && userData.user) {
            const { role, profilType } = userData.user;
            
            // Rediriger selon le role et le profilType
            if (role === "ADMINISTRATEUR") {
              router.push(adminTarget());
            } else if (role === "UTILISATEUR") {
              if (profilType === "PROPRIETAIRE") {
                router.push("/client/proprietaire");
              } else if (profilType === "LOCATAIRE") {
                router.push("/client/locataire");
              } else {
                router.push("/client");
              }
            } else if (role === "NOTAIRE") {
              router.push("/notaire");
            } else {
              // Fallback vers l'interface par défaut
              router.push("/interface");
            }
          }
        } catch (error) {
          console.error("Erreur lors de la vérification de l'utilisateur:", error);
          // En cas d'erreur, rediriger vers l'interface par défaut
          router.push("/interface");
        }
      } else {
        setIsCheckingAuth(false);
      }
    }

    checkAndRedirect();
  }, [session, isPending, router]);

  if (isPending || isCheckingAuth) {
    return <LoadingScreen message="Chargement..." />;
  }

  if (session) {
    // Connecté : l'espace se charge, on le dit au lieu d'afficher une page vide.
    return <LoadingScreen message="Ouverture de votre espace..." />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      // Validation avec Zod
      const result = loginSchema.safeParse(formData);
      if (!result.success) {
        const errors = result.error.flatten().fieldErrors;
        toast.error(errors.email?.[0] || errors.password?.[0] || "Erreur de validation");
        setIsLoading(false);
        return;
      }

      const { data, error } = await signIn.email({
        email: formData.email,
        password: formData.password,
      });

      if (error) {
        toast.error("Erreur de connexion", {
          description: authErrorMessage(error, "Adresse e-mail ou mot de passe incorrect."),
        });
      } else {
        toast.success("Connexion réussie!");
        // Rediriger vers l'interface (ou la page demandée) après connexion réussie
        router.push(adminTarget());
        router.refresh();
      }
    } catch (error: any) {
      toast.error("Une erreur est survenue", {
        description: "La connexion a échoué. Vérifiez votre connexion internet et réessayez.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl font-bold">Connexion</CardTitle>
          <CardDescription>
            Connectez-vous à votre compte pour accéder à l'interface
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="email@example.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                disabled={isLoading}
                required
                className="h-12 text-base"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Mot de passe</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  disabled={isLoading}
                  required
                  className="h-12 pr-10 text-base"
                />
                <Button
                  type="button"
                  variant="ghost"
                  className="absolute right-0 top-0 h-12 w-12 px-0"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>

            <Button type="submit" className="w-full h-12" disabled={isLoading}>
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Connexion...
                </>
              ) : (
                "Se connecter"
              )}
            </Button>
          </form>

        </CardContent>
      </Card>
    </div>
  );
}

